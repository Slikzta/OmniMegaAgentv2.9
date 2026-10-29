import { TextToSpeech, SpeechSynthesisVoice as CapVoice } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';
import { addDebugLog } from './debugLogStore';
import {
  CompanionIdentity,
  PersonaId,
  getActiveIdentity,
  getActivePersonaId,
  getVoiceForPersona,
  getTtsPitch,
  getTtsRate,
  isChatSpeechEnabled,
  GEMINI_LIVE_VOICES,
  VoiceOption,
  getAccentFromLocale,
  setCachedDeviceVoices,
  getCachedDeviceVoices,
  resolveClosestVoice,
  migrateLegacyVoiceSelections,
} from './persona';

let isSpeakingActive = false;
let currentUtterance: SpeechSynthesisUtterance | null = null;

// Raw device voice reference map for native index lookup
let rawNativeVoices: CapVoice[] = [];
let rawWebVoices: SpeechSynthesisVoice[] = [];

// Lazy probe cache: voiceId -> { ok, error, testedAt }
interface ProbeResult {
  ok: boolean;
  error?: string;
  testedAt: number;
}
const probeCache = new Map<string, ProbeResult>();

/**
 * Strips markdown and code blocks for clean, natural speech pronunciation.
 */
export function cleanTextForSpeech(text: string): string {
  if (!text) return '';
  return text
    // Remove multi-line code blocks
    .replace(/```[\s\S]*?```/g, ' [code block omitted] ')
    // Remove inline code ticks
    .replace(/`([^`]+)`/g, '$1')
    // Remove markdown links [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove images ![alt](url) -> ""
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    // Remove markdown headings
    .replace(/^#{1,6}\s+/gm, '')
    // Remove bold and italic markers
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
    // Remove blockquotes
    .replace(/^>\s+/gm, '')
    // Remove bullet characters
    .replace(/^[-*+]\s+/gm, '')
    // Remove extra whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts gender and tone ONLY when explicitly stated in voice metadata.
 * Never guesses from human names.
 */
function extractMetadataGenderAndTone(voice: any): { gender?: 'female' | 'male'; tone?: string } {
  let gender: 'female' | 'male' | undefined = undefined;
  let tone: string | undefined = undefined;

  // 1. Direct object property
  if (voice.gender === 'female' || voice.gender === 'male') {
    gender = voice.gender;
  }

  // 2. Explicit tokens in voiceURI or name (e.g. #female, gender=female, etc.)
  const rawMetadata = `${voice.voiceURI || ''} ${voice.name || ''}`.toLowerCase();
  if (rawMetadata.includes('gender=female') || rawMetadata.includes('gender:female') || rawMetadata.includes('#female')) {
    gender = 'female';
  } else if (rawMetadata.includes('gender=male') || rawMetadata.includes('gender:male') || rawMetadata.includes('#male')) {
    gender = 'male';
  }

  if (rawMetadata.includes('tone=warm') || rawMetadata.includes('tone:warm')) {
    tone = 'warm';
  } else if (rawMetadata.includes('tone=calm') || rawMetadata.includes('tone:calm')) {
    tone = 'calm';
  }

  return { gender, tone };
}

/**
 * Discovers real voices that actually exist on the device at runtime.
 * Calls TextToSpeech.getSupportedVoices() on native, window.speechSynthesis.getVoices() on web.
 */
export async function fetchAvailableDeviceVoices(): Promise<VoiceOption[]> {
  const discovered: VoiceOption[] = [];

  // 1. Check Native Capacitor TTS on Android / iOS
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await TextToSpeech.getSupportedVoices();
      if (res && Array.isArray(res.voices) && res.voices.length > 0) {
        rawNativeVoices = res.voices;
        res.voices.forEach((v, index) => {
          const { gender, tone } = extractMetadataGenderAndTone(v);
          const accent = getAccentFromLocale(v.lang);
          discovered.push({
            id: v.name || `native-voice-${index}`,
            name: v.name || `Device Voice ${index + 1}`,
            lang: v.lang,
            voiceURI: v.voiceURI,
            accent,
            gender,
            tone,
            isLiveVoice: false,
            description: accent ? `${accent} English` : v.lang,
          });
        });
        addDebugLog('TTS:VoiceDiscovery', `Discovered ${discovered.length} real native device voices.`);
      }
    } catch (err: any) {
      addDebugLog('TTS:VoiceDiscoveryError', `Failed to query native getSupportedVoices: ${err?.message || err}`);
    }
  }

  // 2. Web Speech API fallback or web desktop mode
  if (discovered.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      let webVoices = window.speechSynthesis.getVoices();
      if (webVoices.length === 0) {
        // Wait briefly for onvoiceschanged
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => resolve(), 300);
          window.speechSynthesis.onvoiceschanged = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        webVoices = window.speechSynthesis.getVoices();
      }

      rawWebVoices = webVoices;
      webVoices.forEach((v, index) => {
        const { gender, tone } = extractMetadataGenderAndTone(v);
        const accent = getAccentFromLocale(v.lang);
        discovered.push({
          id: v.voiceURI || v.name || `web-voice-${index}`,
          name: v.name || `System Voice ${index + 1}`,
          lang: v.lang,
          voiceURI: v.voiceURI,
          accent,
          gender,
          tone,
          isLiveVoice: false,
          description: accent ? `${accent} (${v.lang})` : v.lang,
        });
      });
      addDebugLog('TTS:VoiceDiscovery', `Discovered ${discovered.length} real Web Speech voices.`);
    } catch (err: any) {
      addDebugLog('TTS:VoiceDiscoveryError', `WebSpeech getVoices error: ${err?.message || err}`);
    }
  }

  // Update cached device voices
  setCachedDeviceVoices(discovered);

  // Migrate any old localStorage keys referencing mock IDs
  migrateLegacyVoiceSelections([...GEMINI_LIVE_VOICES, ...discovered]);

  return [...GEMINI_LIVE_VOICES, ...discovered];
}

/**
 * Lazy voice probe: tests voice only when selected or on Test Voice.
 * Cached to prevent repeated probes.
 */
export async function probeVoice(voice: VoiceOption): Promise<ProbeResult> {
  // If it's a Gemini Live prebuilt voice, it does not use on-device TTS synthesizer
  if (voice.isLiveVoice) {
    return { ok: true, testedAt: Date.now() };
  }

  // Check cache
  const cached = probeCache.get(voice.id);
  if (cached && Date.now() - cached.testedAt < 300000) { // 5-minute cache
    return cached;
  }

  const timeoutMs = 3500;
  let probeTimer: any;

  try {
    const probePromise = (async () => {
      if (Capacitor.isNativePlatform()) {
        const nativeIndex = rawNativeVoices.findIndex(
          (v) => v.name === voice.name || v.voiceURI === voice.voiceURI
        );
        await TextToSpeech.speak({
          text: 'Voice ready',
          lang: voice.lang,
          rate: 1.0,
          pitch: 1.0,
          volume: 0.05,
          voice: nativeIndex >= 0 ? nativeIndex : undefined,
          category: 'ambient',
        });
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        await new Promise<void>((resolve, reject) => {
          const u = new SpeechSynthesisUtterance('Voice ready');
          u.volume = 0.05;
          u.lang = voice.lang;
          const match = rawWebVoices.find(
            (wv) => wv.name === voice.name || wv.voiceURI === voice.voiceURI
          );
          if (match) u.voice = match;
          u.onend = () => resolve();
          u.onerror = (e) => reject(new Error(e.error || 'WebSpeech probe failed'));
          window.speechSynthesis.speak(u);
        });
      }
    })();

    const timeoutPromise = new Promise((_, reject) => {
      probeTimer = setTimeout(() => reject(new Error('Voice probe timed out')), timeoutMs);
    });

    await Promise.race([probePromise, timeoutPromise]);
    clearTimeout(probeTimer);
    await stopSpeaking();

    const result: ProbeResult = { ok: true, testedAt: Date.now() };
    probeCache.set(voice.id, result);
    voice.isUnavailable = false;
    voice.unavailableReason = undefined;
    addDebugLog('TTS:VoiceProbe', `Voice probe SUCCESS: "${voice.name}" (${voice.lang})`);
    return result;
  } catch (err: any) {
    clearTimeout(probeTimer);
    await stopSpeaking();
    const errMsg = err?.message || 'Playback failed';
    const result: ProbeResult = { ok: false, error: errMsg, testedAt: Date.now() };
    probeCache.set(voice.id, result);
    voice.isUnavailable = true;
    voice.unavailableReason = errMsg;
    addDebugLog('TTS:VoiceProbe', `Voice probe FAILED: "${voice.name}" (${voice.lang}) - ${errMsg}`);
    return result;
  }
}

/**
 * Stops any ongoing text-to-speech output (both native and web speech).
 */
export async function stopSpeaking(): Promise<void> {
  isSpeakingActive = false;

  // Web Speech API cancellation
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      currentUtterance = null;
    } catch {
      // Ignore
    }
  }

  // Capacitor Native TextToSpeech stop
  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.stop();
    } catch (err: any) {
      addDebugLog('TTS:StopError', `Native TTS stop error: ${err?.message || err}`);
    }
  }
}

/**
 * Core unified speech execution function.
 * Both real replies and Test Voice preview MUST call this exact pipeline
 * to guarantee identical voice resolution, language code, pitch, and rate.
 */
async function executeSpeechCore(options: {
  text: string;
  voiceId: string;
  identity: CompanionIdentity;
  personaId: PersonaId;
  pitch: number;
  rate: number;
  source: 'chat' | 'test';
}): Promise<{ ok: boolean; error?: string }> {
  const { text, voiceId, identity, personaId, pitch, rate, source } = options;

  const clean = cleanTextForSpeech(text);
  if (!clean || clean.length === 0) {
    return { ok: true };
  }

  // Ensure fresh voice catalog
  let pool = getCachedDeviceVoices();
  if (pool.length === 0) {
    pool = await fetchAvailableDeviceVoices();
  }

  // 1. Resolve requested voice using single source of truth fallback logic
  const allAvailable = [...GEMINI_LIVE_VOICES, ...pool];
  const resolved = resolveClosestVoice(voiceId, allAvailable, identity, personaId);

  addDebugLog(
    'TTS:Speak',
    `[${source.toUpperCase()}] Requested: "${voiceId}", Resolved: "${resolved.name}" (${resolved.lang}, URI: ${resolved.voiceURI || 'none'}), Rate: ${rate}, Pitch: ${pitch}, Identity: ${identity}`
  );

  // Stop prior playback
  await stopSpeaking();
  isSpeakingActive = true;

  // 2. Play via Native Capacitor TTS if on mobile
  if (Capacitor.isNativePlatform()) {
    try {
      // Find exact native voice index
      let nativeIndex: number | undefined = undefined;
      const foundIdx = rawNativeVoices.findIndex(
        (nv) => nv.name === resolved.name || (nv.voiceURI && nv.voiceURI === resolved.voiceURI)
      );
      if (foundIdx >= 0) {
        nativeIndex = foundIdx;
      }

      await TextToSpeech.speak({
        text: clean,
        lang: resolved.lang || 'en-US',
        rate,
        pitch,
        volume: 1.0,
        voice: nativeIndex,
        category: 'ambient',
      });

      isSpeakingActive = false;
      addDebugLog('TTS:PlaybackResult', `Playback OK for "${resolved.name}" via Capacitor TTS`);
      return { ok: true };
    } catch (nativeErr: any) {
      const errMsg = nativeErr?.message || String(nativeErr);
      addDebugLog('TTS:PlaybackResult', `Capacitor TTS error: ${errMsg}. Attempting WebSpeech fallback.`);
      // Proceed to web fallback
    }
  }

  // 3. Web Speech API execution
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.lang = resolved.lang || 'en-US';

      // Match voice in window.speechSynthesis
      const webVoices = rawWebVoices.length > 0 ? rawWebVoices : window.speechSynthesis.getVoices();
      const matched = webVoices.find(
        (wv) => wv.name === resolved.name || (wv.voiceURI && wv.voiceURI === resolved.voiceURI)
      ) || webVoices.find((wv) => wv.lang.toLowerCase() === (resolved.lang || 'en-US').toLowerCase());

      if (matched) {
        utterance.voice = matched;
      }

      await new Promise<void>((resolve, reject) => {
        utterance.onend = () => {
          isSpeakingActive = false;
          currentUtterance = null;
          addDebugLog('TTS:PlaybackResult', `Playback OK for "${resolved.name}" via WebSpeech`);
          resolve();
        };

        utterance.onerror = (e) => {
          isSpeakingActive = false;
          currentUtterance = null;
          if (e.error === 'interrupted' || e.error === 'canceled') {
            resolve();
          } else {
            addDebugLog('TTS:PlaybackResult', `WebSpeech ERROR for "${resolved.name}": ${e.error}`);
            reject(new Error(e.error));
          }
        };

        currentUtterance = utterance;
        window.speechSynthesis.speak(utterance);
      });

      return { ok: true };
    } catch (err: any) {
      isSpeakingActive = false;
      const errMsg = err?.message || 'Speech failed';
      addDebugLog('TTS:PlaybackResult', `Playback ERROR: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
  }

  isSpeakingActive = false;
  addDebugLog('TTS:PlaybackResult', 'No TTS engine available on this environment');
  return { ok: false, error: 'No TTS engine available' };
}

/**
 * Speaks an assistant reply in text chat if speech is enabled.
 */
export async function speakTextChatReply(text: string): Promise<void> {
  if (!isChatSpeechEnabled()) {
    return;
  }

  const identity = getActiveIdentity();
  const personaId = getActivePersonaId();
  const voiceId = getVoiceForPersona(personaId, identity);
  const pitch = getTtsPitch();
  const rate = getTtsRate();

  await executeSpeechCore({
    text,
    voiceId,
    identity,
    personaId,
    pitch,
    rate,
    source: 'chat',
  });
}

/**
 * Test Voice preview: uses the EXACT same resolution, parameters, and speech execution
 * as regular chat replies.
 */
export async function testVoicePlayback(
  voiceId: string,
  text: string,
  identity: CompanionIdentity = getActiveIdentity(),
  personaId: PersonaId = getActivePersonaId()
): Promise<{ ok: boolean; error?: string }> {
  const pitch = getTtsPitch();
  const rate = getTtsRate();

  return await executeSpeechCore({
    text,
    voiceId,
    identity,
    personaId,
    pitch,
    rate,
    source: 'test',
  });
}

export function isSpeaking(): boolean {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return isSpeakingActive || window.speechSynthesis.speaking;
  }
  return isSpeakingActive;
}
