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
  getSelectedVoiceProvider,
  getOpenRouterApiKey,
  OPENROUTER_TTS_ENDPOINT,
  OPENROUTER_TTS_MODEL,
  OPENROUTER_TTS_DEFAULT_VOICE,
} from './persona';

let isSpeakingActive = false;
let currentUtterance: SpeechSynthesisUtterance | null = null;
let currentAudioElement: HTMLAudioElement | null = null;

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
 * Stops any ongoing text-to-speech output (native, web speech, or OpenRouter audio).
 */
export async function stopSpeaking(): Promise<void> {
  isSpeakingActive = false;

  // Stop any active OpenRouter HTMLAudioElement
  if (currentAudioElement) {
    try {
      currentAudioElement.pause();
      currentAudioElement.currentTime = 0;
      currentAudioElement.src = '';
    } catch {}
    currentAudioElement = null;
  }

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
 * Splits long text into chunks of at most maxChars (default 4500, under 5000 limit)
 * splitting cleanly at sentence boundaries (. ! ? \n).
 */
export function splitTextIntoSentenceChunks(text: string, maxChars: number = 4500): string[] {
  if (!text || text.length <= maxChars) {
    return text ? [text] : [];
  }

  const chunks: string[] = [];
  let remaining = text.trim();

  while (remaining.length > 0) {
    if (remaining.length <= maxChars) {
      chunks.push(remaining);
      break;
    }

    // Look for sentence boundary before maxChars
    const slice = remaining.slice(0, maxChars);
    let splitIdx = -1;

    // Look for sentence terminators followed by whitespace
    const sentenceDelims = ['. ', '! ', '? ', '.\n', '!\n', '?\n', '\n\n', '\n'];
    for (const delim of sentenceDelims) {
      const idx = slice.lastIndexOf(delim);
      if (idx > splitIdx && idx > 100) {
        splitIdx = idx + delim.length;
      }
    }

    // Fall back to space boundary if no sentence terminator found
    if (splitIdx === -1) {
      splitIdx = slice.lastIndexOf(' ');
    }

    // Hard fallback if no whitespace found at all
    if (splitIdx <= 0) {
      splitIdx = maxChars;
    }

    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }

  return chunks.filter((c) => c.length > 0);
}

/**
 * Wraps raw 16-bit little-endian PCM audio bytes in a standard 44-byte RIFF/WAV header.
 * Defaults to 44.1 kHz mono 16-bit PCM (HeyGen Voice standard).
 * Trims any trailing odd byte to guarantee valid 16-bit sample boundaries.
 */
export function createWavFromPcm(
  pcmBytes: Uint8Array,
  sampleRate: number = 44100,
  numChannels: number = 1,
  bitsPerSample: number = 16
): Blob {
  // If chunk has an odd byte count, trim the last byte
  const validPcmLength = pcmBytes.length % 2 === 0 ? pcmBytes.length : pcmBytes.length - 1;
  const pcmData = validPcmLength === pcmBytes.length ? pcmBytes : pcmBytes.subarray(0, validPcmLength);

  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const wavHeader = new ArrayBuffer(44);
  const view = new DataView(wavHeader);

  // RIFF Chunk Descriptor
  // "RIFF"
  view.setUint8(0, 0x52);
  view.setUint8(1, 0x49);
  view.setUint8(2, 0x46);
  view.setUint8(3, 0x46);
  // ChunkSize: 36 + SubChunk2Size
  view.setUint32(4, 36 + validPcmLength, true);
  // "WAVE"
  view.setUint8(8, 0x57);
  view.setUint8(9, 0x41);
  view.setUint8(10, 0x56);
  view.setUint8(11, 0x45);

  // "fmt " sub-chunk
  view.setUint8(12, 0x66);
  view.setUint8(13, 0x6d);
  view.setUint8(14, 0x74);
  view.setUint8(15, 0x20);
  // Subchunk1Size: 16 for PCM
  view.setUint32(16, 16, true);
  // AudioFormat: 1 for PCM (uncompressed)
  view.setUint16(20, 1, true);
  // NumChannels: 1 (mono)
  view.setUint16(22, numChannels, true);
  // SampleRate: 44100
  view.setUint32(24, sampleRate, true);
  // ByteRate
  view.setUint32(28, byteRate, true);
  // BlockAlign
  view.setUint16(32, blockAlign, true);
  // BitsPerSample: 16
  view.setUint16(34, bitsPerSample, true);

  // "data" sub-chunk
  view.setUint8(36, 0x64);
  view.setUint8(37, 0x61);
  view.setUint8(38, 0x74);
  view.setUint8(39, 0x61);
  // Subchunk2Size: number of bytes in data
  view.setUint32(40, validPcmLength, true);

  return new Blob([wavHeader, pcmData], { type: 'audio/wav' });
}

/**
 * Synthesizes and plays audio via OpenRouter Text-to-Speech API.
 * POST https://openrouter.ai/api/v1/audio/speech
 * Body: { model: "heygen/heygen-voice-1-turbo:free", input, voice: "nadine", response_format: "pcm" }
 * Wraps raw 44.1 kHz mono PCM in a standard WAV header and plays through Audio().
 */
export async function playOpenRouterTts(options: {
  text: string;
  voice?: string;
  source: 'chat' | 'test';
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    addDebugLog('TTS:OpenRouter', `status: failed, bytes: 0, latency: 0ms, error: "OpenRouter API key missing"`);
    return { ok: false, error: 'OpenRouter API key missing' };
  }

  const clean = cleanTextForSpeech(options.text);
  if (!clean) return { ok: true };

  const chunks = splitTextIntoSentenceChunks(clean, 4500);
  const voice = options.voice || OPENROUTER_TTS_DEFAULT_VOICE;

  await stopSpeaking();
  isSpeakingActive = true;

  for (let i = 0; i < chunks.length; i++) {
    if (!isSpeakingActive) break; // User stopped speech

    const chunk = chunks[i];
    const startTime = Date.now();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);

      const res = await fetch(OPENROUTER_TTS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Sierra',
        },
        body: JSON.stringify({
          model: OPENROUTER_TTS_MODEL,
          input: chunk,
          voice,
          response_format: 'pcm',
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const latencyMs = Date.now() - startTime;

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        addDebugLog(
          'TTS:OpenRouter',
          `status: error (${res.status}), bytes: 0, latency: ${latencyMs}ms, error: "${errText.slice(0, 120)}"`
        );
        return { ok: false, error: `OpenRouter TTS HTTP ${res.status}` };
      }

      const contentType = res.headers.get('content-type') || '';
      const arrayBuffer = await res.arrayBuffer();
      const rawBytes = arrayBuffer.byteLength;

      // Treat empty or JSON error responses as failure
      if (rawBytes === 0 || (contentType.includes('application/json') && !contentType.includes('audio') && !contentType.includes('octet-stream'))) {
        addDebugLog(
          'TTS:OpenRouter',
          `status: error, bytes: ${rawBytes}, latency: ${latencyMs}ms, error: "Received non-audio response (${contentType})"`
        );
        return { ok: false, error: 'Non-audio response from OpenRouter TTS' };
      }

      addDebugLog(
        'TTS:OpenRouter',
        `status: ok, bytes: ${rawBytes}, latency: ${latencyMs}ms, chunk: ${i + 1}/${chunks.length}`
      );

      // Wrap raw 44.1 kHz 16-bit mono PCM into standard WAV Blob
      const pcmUint8 = new Uint8Array(arrayBuffer);
      const wavBlob = createWavFromPcm(pcmUint8, 44100, 1, 16);

      // Play audio blob
      if (!isSpeakingActive) break;

      const audioUrl = URL.createObjectURL(wavBlob);
      await new Promise<void>((resolve, reject) => {
        const audio = new Audio(audioUrl);
        currentAudioElement = audio;

        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          currentAudioElement = null;
          resolve();
        };

        audio.onerror = (e) => {
          URL.revokeObjectURL(audioUrl);
          currentAudioElement = null;
          reject(new Error('Audio playback failed'));
        };

        audio.play().catch((playErr) => {
          URL.revokeObjectURL(audioUrl);
          currentAudioElement = null;
          reject(playErr);
        });
      });
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const isTimeout = err?.name === 'AbortError';
      const errMsg = isTimeout ? 'Request timed out after 20s' : (err?.message || 'Network error');
      addDebugLog(
        'TTS:OpenRouter',
        `status: error, bytes: 0, latency: ${latencyMs}ms, error: "${errMsg}"`
      );
      return { ok: false, error: errMsg };
    }
  }

  isSpeakingActive = false;
  return { ok: true };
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
  const provider = getSelectedVoiceProvider();

  // Route to OpenRouter Voice if chosen
  if (provider === 'openrouter') {
    const res = await playOpenRouterTts({ text, voice: OPENROUTER_TTS_DEFAULT_VOICE, source: 'chat' });
    if (res.ok) {
      return;
    }
    // Fall back to native on failure
    addDebugLog('TTS:OpenRouter', `Falling back to native TTS due to OpenRouter failure (${res.error})`);
  }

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
  personaId: PersonaId = getActivePersonaId(),
  providerOverride?: 'native' | 'openrouter'
): Promise<{ ok: boolean; error?: string }> {
  const pitch = getTtsPitch();
  const rate = getTtsRate();
  const provider = providerOverride || getSelectedVoiceProvider();

  if (provider === 'openrouter') {
    const res = await playOpenRouterTts({ text, voice: OPENROUTER_TTS_DEFAULT_VOICE, source: 'test' });
    if (res.ok) {
      return { ok: true };
    }
    addDebugLog('TTS:OpenRouter', `OpenRouter test failed (${res.error}), falling back to native TTS`);
  }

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
