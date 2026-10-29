import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';
import { addDebugLog } from './debugLogStore';
import {
  getActiveIdentity,
  getActivePersonaId,
  getVoiceForPersona,
  getTtsPitch,
  getTtsRate,
  OPEN_VOICE_POOL,
  isChatSpeechEnabled,
} from './persona';

let isSpeakingActive = false;
let currentUtterance: SpeechSynthesisUtterance | null = null;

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
 * Resolves current TTS language and parameters based on active Persona and Identity voice choice.
 */
export function getCurrentTtsParams() {
  const identity = getActiveIdentity();
  const personaId = getActivePersonaId();
  const voiceId = getVoiceForPersona(personaId, identity);
  const voiceObj = OPEN_VOICE_POOL.find((v) => v.id === voiceId);

  const pitch = getTtsPitch();
  const rate = getTtsRate();
  const lang = voiceObj?.ttsLang || 'en-US';

  return { identity, personaId, voiceId, voiceObj, pitch, rate, lang };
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
 * Speaks an assistant reply in text chat if speech is enabled.
 */
export async function speakTextChatReply(text: string): Promise<void> {
  if (!isChatSpeechEnabled()) {
    return;
  }

  const clean = cleanTextForSpeech(text);
  if (!clean || clean.length < 2) {
    return;
  }

  // Cancel prior speech first
  await stopSpeaking();
  isSpeakingActive = true;

  const { voiceId, lang, pitch, rate, identity } = getCurrentTtsParams();
  addDebugLog('TTS:Speak', `Speaking chat reply (${clean.length} chars) with voice ${voiceId} [${identity}], rate=${rate}, pitch=${pitch}`);

  // 1. Try Native Capacitor TTS first if available on mobile
  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.speak({
        text: clean,
        lang: lang,
        rate: rate,
        pitch: pitch,
        volume: 1.0,
        category: 'ambient',
      });
      isSpeakingActive = false;
      return;
    } catch (nativeErr: any) {
      addDebugLog('TTS:NativeError', `Capacitor TTS speak error: ${nativeErr?.message || nativeErr}. Falling back to Web Speech.`);
    }
  }

  // 2. Web Speech API fallback
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.lang = lang;

      // Match voice in window.speechSynthesis if available
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const match = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
        if (match) {
          utterance.voice = match;
        }
      }

      utterance.onend = () => {
        isSpeakingActive = false;
        currentUtterance = null;
      };

      utterance.onerror = (e) => {
        isSpeakingActive = false;
        currentUtterance = null;
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          addDebugLog('TTS:WebSpeechError', `WebSpeech error: ${e.error}`);
        }
      };

      currentUtterance = utterance;
      window.speechSynthesis.speak(utterance);
    } catch (err: any) {
      isSpeakingActive = false;
      addDebugLog('TTS:WebSpeechException', `WebSpeech exception: ${err?.message || err}`);
    }
  }
}

export function isSpeaking(): boolean {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return isSpeakingActive || window.speechSynthesis.speaking;
  }
  return isSpeakingActive;
}
