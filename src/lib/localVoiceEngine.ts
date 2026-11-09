import { Capacitor, registerPlugin } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import {
  buildSierraSystemInstruction,
  isMemoryInjectionEnabled,
  setMemoryInjectionEnabled,
  MAX_INJECTED_MEMORY_SUMMARIES,
  MAX_INJECTED_MEMORY_CHARS,
  type CompanionIdentity,
  type PersonaId,
  type ContentMode,
} from './persona';
import { addDebugLog } from './debugLogStore';

export type LiveVoiceProviderId = 'gemini' | 'local';
export type LocalLlmPresetId = 'small' | 'default' | 'large' | 'custom';
export type LocalWhisperSizeId = 'base.en' | 'tiny.en';
export type LocalTtsEngineId = 'piper' | 'android_tts';
export type LocalChatTemplateId = 'llama3' | 'chatml';

export type LocalVoiceStatus =
  | 'idle'
  | 'downloading'
  | 'loading_model'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'error';

export type LocalModelDownloadItemState =
  | 'not_downloaded'
  | 'downloading'
  | 'paused'
  | 'downloaded'
  | 'ready'
  | 'error';

export interface LocalModelArtifactSpec {
  id: string;
  category: 'llm' | 'stt' | 'vad' | 'tts' | 'tts_config';
  label: string;
  repoId: string;
  repoUrl: string;
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string | null;
  license: string;
  quantization?: string;
  chatTemplate?: LocalChatTemplateId;
  warning?: string;
  speedHeatWarning?: boolean;
}

export interface LocalVoiceSettings {
  llmPreset: LocalLlmPresetId;
  llmTier?: LocalLlmPresetId;
  customGgufUrl: string;
  customGgufFilename?: string;
  customChatTemplate: LocalChatTemplateId;
  whisperSize: LocalWhisperSizeId;
  ttsEngine: LocalTtsEngineId;
  silenceTimeoutMs: number;
  minUtteranceMs: number;
  preRollMs: number;
  bargeInSustainedMs: number;
  bargeInThreshold: number;
  bargeInSpeakerBoost: number;
  injectMemory?: boolean;
}

export interface LocalVoiceMemoryAndSpeedStats {
  usedRamMb: number;
  availableRamMb: number;
  totalRamMb: number;
  tokensPerSec: number;
  timeToFirstAudioMs: number;
  lastTurnLatencyMs: number;
  thermalStatus: 'none' | 'light' | 'moderate' | 'severe' | 'critical' | string;
  modelLoaded: boolean;
  inferenceThreads?: number;
  lastNativeError?: string;
}

export const LIVE_VOICE_PROVIDER_STORAGE_KEY = 'sierra_live_voice_provider';
export const LOCAL_VOICE_SETTINGS_STORAGE_KEY = 'sierra_local_voice_settings_v1';

/**
 * Verified Hugging Face repositories, filenames, exact byte sizes, SHA-256 hashes, and licenses.
 */
export const LOCAL_LLM_MODELS: Record<Exclude<LocalLlmPresetId, 'custom'>, LocalModelArtifactSpec> = {
  small: {
    id: 'llm-small-qwen2.5-1.5b',
    category: 'llm',
    label: 'Small — Qwen2.5 1.5B Instruct Abliterated (Q4_K_M)',
    repoId: 'mradermacher/Qwen2.5-1.5B-Instruct-abliterated-GGUF',
    repoUrl: 'https://huggingface.co/mradermacher/Qwen2.5-1.5B-Instruct-abliterated-GGUF',
    filename: 'Qwen2.5-1.5B-Instruct-abliterated.Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/mradermacher/Qwen2.5-1.5B-Instruct-abliterated-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-abliterated.Q4_K_M.gguf',
    sizeBytes: 986049088,
    sha256: '59aa9f44bde5349dbe292d7024d197db605f422b8baf65f3246a59abbde4e8e9',
    license: 'Apache-2.0',
    quantization: 'Q4_K_M',
    chatTemplate: 'chatml',
  },
  default: {
    id: 'llm-default-llama3.2-3b',
    category: 'llm',
    label: 'Default — Llama 3.2 3B Instruct Uncensored (Q4_K_M)',
    repoId: 'bartowski/Llama-3.2-3B-Instruct-uncensored-GGUF',
    repoUrl: 'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-uncensored-GGUF',
    filename: 'Llama-3.2-3B-Instruct-uncensored-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-uncensored-GGUF/resolve/main/Llama-3.2-3B-Instruct-uncensored-Q4_K_M.gguf',
    sizeBytes: 2241003904,
    sha256: '80f532552e3d56e366226f428395de8285a671f2da1d5fd68563741181b77a95',
    license: 'Llama 3.2 Community License',
    quantization: 'Q4_K_M',
    chatTemplate: 'llama3',
  },
  large: {
    id: 'llm-large-dolphin3-8b',
    category: 'llm',
    label: 'Large — Dolphin 3.0 Llama 3.1 8B (Q4_K_M)',
    repoId: 'bartowski/Dolphin3.0-Llama3.1-8B-GGUF',
    repoUrl: 'https://huggingface.co/bartowski/Dolphin3.0-Llama3.1-8B-GGUF',
    filename: 'Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Dolphin3.0-Llama3.1-8B-GGUF/resolve/main/Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf',
    sizeBytes: 4920749472,
    sha256: '268390e07edd407ad93ea21a868b7ae995b5950e01cad0db9e1802ae5049d405',
    license: 'Llama 3.1 Community License',
    quantization: 'Q4_K_M',
    chatTemplate: 'chatml',
    warning:
      'Warning: 8B parameter model (~4.92 GB) requires 8+ GB free RAM, runs significantly slower on mobile CPUs, and generates noticeable device heat and battery drain.',
    speedHeatWarning: true,
  },
};

export const LOCAL_WHISPER_MODELS: Record<LocalWhisperSizeId, LocalModelArtifactSpec> = {
  'base.en': {
    id: 'stt-whisper-base-en',
    category: 'stt',
    label: 'Whisper.cpp base.en (Default STT)',
    repoId: 'ggerganov/whisper.cpp',
    repoUrl: 'https://huggingface.co/ggerganov/whisper.cpp',
    filename: 'ggml-base.en.bin',
    downloadUrl: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin',
    sizeBytes: 147964211,
    sha256: 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002',
    license: 'MIT',
  },
  'tiny.en': {
    id: 'stt-whisper-tiny-en',
    category: 'stt',
    label: 'Whisper.cpp tiny.en (Fast STT)',
    repoId: 'ggerganov/whisper.cpp',
    repoUrl: 'https://huggingface.co/ggerganov/whisper.cpp',
    filename: 'ggml-tiny.en.bin',
    downloadUrl: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin',
    sizeBytes: 77704715,
    sha256: '921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f',
    license: 'MIT',
  },
};

export const LOCAL_SILERO_VAD_MODEL: LocalModelArtifactSpec = {
  id: 'vad-silero',
  category: 'vad',
  label: 'Silero VAD v5 (ONNX Runtime)',
  repoId: 'onnx-community/silero-vad',
  repoUrl: 'https://huggingface.co/onnx-community/silero-vad',
  filename: 'silero_vad.onnx',
  downloadUrl: 'https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx',
  sizeBytes: 2243022,
  sha256: 'a4a068cd6cf1ea8355b84327595838ca748ec29a25bc91fc82e6c299ccdc5808',
  license: 'MIT',
};

export const LOCAL_PIPER_VOICE_MODEL: LocalModelArtifactSpec = {
  id: 'tts-piper-lessac-en',
  category: 'tts',
  label: 'Piper TTS Voice (en_US-lessac-medium ONNX)',
  repoId: 'rhasspy/piper-voices',
  repoUrl: 'https://huggingface.co/rhasspy/piper-voices',
  filename: 'en_US-lessac-medium.onnx',
  downloadUrl:
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx',
  sizeBytes: 63201294,
  sha256: '5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f',
  license: 'MIT',
};

export const LOCAL_PIPER_VOICE_CONFIG: LocalModelArtifactSpec = {
  id: 'tts-piper-lessac-config',
  category: 'tts_config',
  label: 'Piper TTS Config (en_US-lessac-medium.onnx.json)',
  repoId: 'rhasspy/piper-voices',
  repoUrl: 'https://huggingface.co/rhasspy/piper-voices',
  filename: 'en_US-lessac-medium.onnx.json',
  downloadUrl:
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json',
  sizeBytes: 4885,
  sha256: 'efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0',
  license: 'MIT',
};

export const LOCAL_MODEL_CATALOG: Record<string, LocalModelArtifactSpec> = {
  [LOCAL_LLM_MODELS.small.id]: LOCAL_LLM_MODELS.small,
  [LOCAL_LLM_MODELS.default.id]: LOCAL_LLM_MODELS.default,
  [LOCAL_LLM_MODELS.large.id]: LOCAL_LLM_MODELS.large,
  [LOCAL_WHISPER_MODELS['base.en'].id]: LOCAL_WHISPER_MODELS['base.en'],
  [LOCAL_WHISPER_MODELS['tiny.en'].id]: LOCAL_WHISPER_MODELS['tiny.en'],
  [LOCAL_SILERO_VAD_MODEL.id]: LOCAL_SILERO_VAD_MODEL,
  [LOCAL_PIPER_VOICE_MODEL.id]: LOCAL_PIPER_VOICE_MODEL,
  [LOCAL_PIPER_VOICE_CONFIG.id]: LOCAL_PIPER_VOICE_CONFIG,
};

export const DEFAULT_LOCAL_VOICE_SETTINGS: LocalVoiceSettings = {
  llmPreset: 'default',
  customGgufUrl: '',
  customChatTemplate: 'chatml',
  whisperSize: 'base.en',
  ttsEngine: 'piper',
  silenceTimeoutMs: 600,
  minUtteranceMs: 300,
  preRollMs: 300,
  bargeInSustainedMs: 250,
  bargeInThreshold: 0.65,
  bargeInSpeakerBoost: 0.15,
  injectMemory: true,
};

export function getLiveVoiceProvider(): LiveVoiceProviderId {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(LIVE_VOICE_PROVIDER_STORAGE_KEY);
      if (val === 'local' || val === 'gemini') return val;
    }
  } catch {}
  return 'gemini';
}

export function setLiveVoiceProvider(provider: LiveVoiceProviderId): LiveVoiceProviderId {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LIVE_VOICE_PROVIDER_STORAGE_KEY, provider);
    }
  } catch {}
  return provider;
}

export function getLocalVoiceSettings(): LocalVoiceSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_VOICE_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_LOCAL_VOICE_SETTINGS,
          ...parsed,
          injectMemory:
            parsed.injectMemory !== undefined ? Boolean(parsed.injectMemory) : isMemoryInjectionEnabled(),
        };
      }
    }
  } catch {}
  return {
    ...DEFAULT_LOCAL_VOICE_SETTINGS,
    injectMemory: isMemoryInjectionEnabled(),
  };
}

export function saveLocalVoiceSettings(patch: Partial<LocalVoiceSettings>): LocalVoiceSettings {
  const next: LocalVoiceSettings = {
    ...getLocalVoiceSettings(),
    ...patch,
  };
  if (patch.injectMemory !== undefined) {
    setMemoryInjectionEnabled(Boolean(patch.injectMemory));
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function getActiveLlmArtifactSpec(settings: LocalVoiceSettings): LocalModelArtifactSpec {
  const preset = settings.llmTier || settings.llmPreset || 'default';
  if (preset === 'custom') {
    const url = (settings.customGgufUrl || '').trim();
    const derivedFilename =
      settings.customGgufFilename?.trim() ||
      (url ? decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'custom-model.gguf') : 'custom-model.gguf');
    return {
      id: 'llm-custom-gguf',
      category: 'llm',
      label: `Custom GGUF (${derivedFilename})`,
      repoId: 'custom',
      repoUrl: url,
      filename: derivedFilename.endsWith('.gguf') ? derivedFilename : `${derivedFilename}.gguf`,
      downloadUrl: url,
      sizeBytes: 0,
      sha256: null,
      license: 'Custom',
      quantization: 'GGUF',
      chatTemplate: settings.customChatTemplate || 'chatml',
    };
  }
  return LOCAL_LLM_MODELS[preset] || LOCAL_LLM_MODELS.default;
}

export function getRequiredModelsForSettings(settings: LocalVoiceSettings): LocalModelArtifactSpec[] {
  const llm = getActiveLlmArtifactSpec(settings);
  const whisper = LOCAL_WHISPER_MODELS[settings.whisperSize] || LOCAL_WHISPER_MODELS['base.en'];
  const list: LocalModelArtifactSpec[] = [llm, whisper, LOCAL_SILERO_VAD_MODEL];
  if (settings.ttsEngine === 'piper') {
    list.push(LOCAL_PIPER_VOICE_MODEL, LOCAL_PIPER_VOICE_CONFIG);
  }
  return list;
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

export function evaluateDownloadPreflight(params: {
  requiredBytes?: number;
  alreadyDownloadedBytes?: number;
  freeStorageBytes?: number;
  freeBytes?: number;
  isWifi: boolean;
  selectedIds?: string[];
}): {
  hasEnoughStorage: boolean;
  lowStorageWarning: boolean;
  wifiWarning: string | null;
  storageWarning: string | null;
  remainingBytes: number;
} {
  let required = params.requiredBytes ?? 0;
  if (Array.isArray(params.selectedIds) && params.selectedIds.length > 0 && !params.requiredBytes) {
    required = params.selectedIds.reduce((acc, id) => acc + (LOCAL_MODEL_CATALOG[id]?.sizeBytes || 0), 0);
  }
  const already = params.alreadyDownloadedBytes ?? 0;
  const remainingBytes = Math.max(0, required - already);
  const free = params.freeStorageBytes ?? params.freeBytes ?? 32 * 1024 * 1024 * 1024;
  // Require 20% headroom or at least 500 MB buffer
  const neededWithBuffer = Math.max(Math.ceil(remainingBytes * 1.2), remainingBytes + 200 * 1024 * 1024);
  const hasEnoughStorage = remainingBytes === 0 || free >= neededWithBuffer;
  const lowStorageWarning = !hasEnoughStorage;

  return {
    hasEnoughStorage,
    lowStorageWarning,
    remainingBytes,
    wifiWarning: !params.isWifi
      ? `You are not on Wi-Fi. Downloading ${formatBytesHuman(remainingBytes)} over cellular data may incur charges.`
      : null,
    storageWarning: !hasEnoughStorage
      ? `Insufficient free storage: ${formatBytesHuman(free)} available, but ${formatBytesHuman(neededWithBuffer)} is recommended.`
      : null,
  };
}

/**
 * Streaming Sentence Splitter:
 * - Splits LLM tokens into spoken sentences at '.', '?', '!', and '\n'.
 * - Ignores common abbreviations (Dr., Mr., Mrs., Ms., St., e.g., i.e., U.S., etc.) and decimal numbers (e.g. 3.14).
 * - Flushes the first clause early at ',', ';', ':', or '—' once it reaches minFirstClauseChars to minimize TTFA.
 * - Strips markdown syntax and emoji so TTS speaks clean prose.
 */
const COMMON_ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'ave',
  'blvd',
  'vs',
  'etc',
  'fig',
  'inc',
  'ltd',
  'co',
  'corp',
  'e.g',
  'i.e',
  'u.s',
  'u.k',
]);

export function sanitizeSpokenSentence(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class LocalSentenceSplitter {
  private buffer = '';
  private hasFlushedFirstClause = false;
  private readonly minFirstClauseChars: number;

  constructor(options?: { minFirstClauseChars?: number }) {
    this.minFirstClauseChars = options?.minFirstClauseChars ?? 28;
  }

  public pushToken(token: string): string[] {
    if (!token) return [];
    this.buffer += token;
    const emitted: string[] = [];

    let scanIdx = 0;
    while (scanIdx < this.buffer.length) {
      const ch = this.buffer[scanIdx];

      // 1. Early first-clause flush at comma/semicolon/colon/em-dash to reduce Time-To-First-Audio
      if (
        !this.hasFlushedFirstClause &&
        (ch === ',' || ch === ';' || ch === ':' || ch === '—') &&
        scanIdx + 1 >= this.minFirstClauseChars
      ) {
        const nextChar = this.buffer[scanIdx + 1];
        if (nextChar === ' ' || nextChar === '\n') {
          const candidate = sanitizeSpokenSentence(this.buffer.slice(0, scanIdx + 1));
          if (candidate.length >= 12) {
            emitted.push(candidate);
            this.hasFlushedFirstClause = true;
            this.buffer = this.buffer.slice(scanIdx + 2);
            scanIdx = 0;
            continue;
          }
        }
      }

      // 2. Hard newline boundary
      if (ch === '\n') {
        const candidate = sanitizeSpokenSentence(this.buffer.slice(0, scanIdx));
        this.buffer = this.buffer.slice(scanIdx + 1);
        scanIdx = 0;
        if (candidate) {
          emitted.push(candidate);
          this.hasFlushedFirstClause = true;
        }
        continue;
      }

      // 3. Sentence-ending punctuation (., ?, !)
      if (ch === '.' || ch === '?' || ch === '!') {
        let endIdx = scanIdx;
        while (
          endIdx + 1 < this.buffer.length &&
          (this.buffer[endIdx + 1] === '.' ||
            this.buffer[endIdx + 1] === '?' ||
            this.buffer[endIdx + 1] === '!' ||
            this.buffer[endIdx + 1] === '"' ||
            this.buffer[endIdx + 1] === ')' ||
            this.buffer[endIdx + 1] === "'")
        ) {
          endIdx++;
        }

        const charAfter = this.buffer[endIdx + 1];
        const isAtEndOrFollowedBySpace =
          endIdx + 1 >= this.buffer.length || charAfter === ' ' || charAfter === '\n';

        if (!isAtEndOrFollowedBySpace) {
          scanIdx = endIdx + 1;
          continue;
        }

        if (ch === '.') {
          // Check decimal number (e.g., 3.14)
          const prevChar = scanIdx > 0 ? this.buffer[scanIdx - 1] : '';
          const nextImmediate = this.buffer[scanIdx + 1] || '';
          if (/\d/.test(prevChar) && /\d/.test(nextImmediate)) {
            scanIdx++;
            continue;
          }

          // If period is at the very end of the current buffer and could be followed by a digit or abbreviation letter,
          // wait for the next token unless it's clearly the end of a sentence followed by space or flush()
          const prefix = this.buffer.slice(0, scanIdx + 1);
          const wordMatch = prefix.match(/([A-Za-z.]+)\.$/);
          if (wordMatch) {
            const wordLower = wordMatch[1].toLowerCase();
            if (
              COMMON_ABBREVIATIONS.has(wordLower) ||
              /^[a-z]\.[a-z]$/i.test(wordLower) ||
              /^[A-Z]$/.test(wordMatch[1])
            ) {
              scanIdx = endIdx + 1;
              continue;
            }
          }
        }

        // Wait for at least one trailing space/newline or end of punctuation cluster if at buffer end with '.'
        if (ch === '.' && endIdx + 1 >= this.buffer.length && this.buffer.length < 24) {
          break;
        }

        const rawSentence = this.buffer.slice(0, endIdx + 1);
        const cleaned = sanitizeSpokenSentence(rawSentence);
        this.buffer = this.buffer.slice(endIdx + 1).replace(/^\s+/, '');
        scanIdx = 0;
        if (cleaned) {
          emitted.push(cleaned);
          this.hasFlushedFirstClause = true;
        }
        continue;
      }

      scanIdx++;
    }

    return emitted;
  }

  public flush(): string {
    const cleaned = sanitizeSpokenSentence(this.buffer);
    this.buffer = '';
    return cleaned;
  }
}

export interface LocalChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  interrupted?: boolean;
  timestamp: number;
}

export interface LocalVoiceStateMachineConfig {
  sampleRate?: number;
  preRollMs?: number;
  speechStartMs?: number;
  silenceEndTimeoutMs?: number;
  silenceTimeoutMs?: number;
  minUtteranceDurationMs?: number;
  minUtteranceMs?: number;
  vadThreshold?: number;
  bargeInThreshold?: number;
  speakerEchoMargin?: number;
  bargeInSpeakerBoost?: number;
  bargeInSustainedMs?: number;
  maxHistoryTurns?: number;
}

export interface LocalVoiceStateMachineHooks {
  onStatusChange?: (status: LocalVoiceStatus, reason?: string) => void;
  stopAndFlushAudioPlayback: () => void;
  cancelLlmGeneration: () => void;
  cancelTtsAndEmptyQueue: () => void;
  onBargeInTriggered?: (arg: any) => void;
  onUtteranceFinished?: (audio: Float32Array) => void;
}

export type InternalTurnMachineState =
  | 'idle'
  | 'listening_utterance'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

/**
 * Turn & Barge-In State Machine:
 * - Maintains a circular pre-roll PCM buffer (~300 ms) so the first syllable is never clipped.
 * - Starts an utterance after sustained speech, commits after ~600 ms of silence, and discards utterances < 300 ms.
 * - Keeps VAD running while Sierra speaks with a raised threshold (bargeInThreshold + speakerEchoMargin).
 * - On sustained speech (~250 ms) during TTS playback, triggers interruption in strict order:
 *   1. stopAndFlushAudioPlayback()
 *   2. cancelLlmGeneration()
 *   3. cancelTtsAndEmptyQueue()
 *   4. Records only the actually spoken sentences in chat history (marked interrupted: true)
 *   5. Captures the new utterance including the audio frames that triggered the interrupt.
 * - Caps chat history at the last 20 turns (40 messages).
 */
export class LocalVoiceTurnStateMachine {
  private state: InternalTurnMachineState = 'idle';
  private readonly sampleRate: number;
  private readonly preRollSamples: number;
  private readonly speechStartMs: number;
  private readonly silenceEndTimeoutMs: number;
  private readonly minUtteranceDurationMs: number;
  private readonly vadThreshold: number;
  private readonly bargeInThreshold: number;
  private readonly speakerEchoMargin: number;
  private readonly bargeInSustainedMs: number;
  private readonly maxHistoryTurns: number;
  private readonly hooks: LocalVoiceStateMachineHooks;

  private preRollFrames: Float32Array[] = [];
  private preRollSampleCount = 0;

  private utteranceFrames: Float32Array[] = [];
  private speechAccumulatedMs = 0;
  private silenceAccumulatedMs = 0;
  private utteranceSpeechDurationMs = 0;

  private bargeInFrames: Float32Array[] = [];
  private bargeInAccumulatedMs = 0;

  private activeTurnId = 0;
  private currentTurnSpokenSentences: string[] = [];
  private history: LocalChatHistoryMessage[] = [];

  constructor(config: LocalVoiceStateMachineConfig, hooks: LocalVoiceStateMachineHooks) {
    this.sampleRate = config.sampleRate ?? 16000;
    const preRollMs = config.preRollMs ?? 300;
    this.preRollSamples = Math.max(480, Math.round((this.sampleRate * preRollMs) / 1000));
    this.speechStartMs = config.speechStartMs ?? 90;
    this.silenceEndTimeoutMs = config.silenceEndTimeoutMs ?? config.silenceTimeoutMs ?? 600;
    this.minUtteranceDurationMs = config.minUtteranceDurationMs ?? config.minUtteranceMs ?? 300;
    this.vadThreshold = config.vadThreshold ?? 0.45;
    this.bargeInThreshold = config.bargeInThreshold ?? 0.65;
    this.speakerEchoMargin = config.speakerEchoMargin ?? config.bargeInSpeakerBoost ?? 0.15;
    this.bargeInSustainedMs = config.bargeInSustainedMs ?? 250;
    this.maxHistoryTurns = config.maxHistoryTurns ?? 20;
    this.hooks = hooks;
  }

  public getState(): InternalTurnMachineState {
    return this.state;
  }

  public startListening(): void {
    this.state = 'idle';
    this.hooks.onStatusChange?.('listening');
  }

  private pushPreRollFrame(frame: Float32Array): void {
    const copy = new Float32Array(frame);
    this.preRollFrames.push(copy);
    this.preRollSampleCount += copy.length;
    while (this.preRollSampleCount > this.preRollSamples && this.preRollFrames.length > 1) {
      const removed = this.preRollFrames.shift()!;
      this.preRollSampleCount -= removed.length;
    }
  }

  private concatFrames(frames: Float32Array[]): Float32Array {
    const total = frames.reduce((acc, f) => acc + f.length, 0);
    const out = new Float32Array(total);
    let offset = 0;
    for (const f of frames) {
      out.set(f, offset);
      offset += f.length;
    }
    return out;
  }

  public processFrame(
    pcmFrame: Float32Array,
    vadProb: number,
    frameDurationMs = 30,
  ): {
    state: InternalTurnMachineState;
    bargeInTriggered: boolean;
    utteranceCommitted: boolean;
  } {
    // 1. If Sierra is currently speaking, monitor for Barge-In above raised threshold
    if (this.state === 'speaking') {
      const effectiveThreshold = Math.min(0.95, this.bargeInThreshold + this.speakerEchoMargin);
      if (vadProb >= effectiveThreshold) {
        this.bargeInAccumulatedMs += frameDurationMs;
        this.bargeInFrames.push(new Float32Array(pcmFrame));

        if (this.bargeInAccumulatedMs >= this.bargeInSustainedMs) {
          // Execute barge-in in exact required sequence:
          // (1) Stop and flush audio playback
          this.hooks.stopAndFlushAudioPlayback();
          // (2) Cancel LLM generation
          this.hooks.cancelLlmGeneration();
          // (3) Cancel TTS and empty its queue
          this.hooks.cancelTtsAndEmptyQueue();

          // Record only the spoken prefix in chat history marked as interrupted
          const spokenPrefix = this.currentTurnSpokenSentences.join(' ').trim();
          if (spokenPrefix) {
            this.pushHistoryMessage({
              role: 'assistant',
              content: spokenPrefix,
              interrupted: true,
              timestamp: Date.now(),
            });
          }
          this.currentTurnSpokenSentences = [];

          // (4) Transition immediately to capturing the new utterance including the pre-roll & trigger audio
          const triggerAudio = this.concatFrames([...this.preRollFrames, ...this.bargeInFrames]);
          this.utteranceFrames = [...this.preRollFrames, ...this.bargeInFrames];
          this.utteranceSpeechDurationMs = this.bargeInAccumulatedMs;
          this.silenceAccumulatedMs = 0;
          this.bargeInFrames = [];
          const sustainedMs = this.bargeInAccumulatedMs;
          this.bargeInAccumulatedMs = 0;
          this.state = 'listening_utterance';

          if (this.hooks.onBargeInTriggered) {
            // Support both Float32Array listener (unit test) and metadata listener (LiveVoice UI)
            try {
              (triggerAudio as any).spokenText = spokenPrefix;
              (triggerAudio as any).interruptedTurnId = this.activeTurnId;
              (triggerAudio as any).sustainedSpeechMs = sustainedMs;
              (triggerAudio as any).effectiveThreshold = effectiveThreshold;
            } catch {}
            this.hooks.onBargeInTriggered(triggerAudio);
          }
          this.hooks.onStatusChange?.('interrupted', 'User barge-in');
          return {
            state: this.state,
            bargeInTriggered: true,
            utteranceCommitted: false,
          };
        }
      } else {
        this.bargeInAccumulatedMs = 0;
        this.bargeInFrames = [];
        this.pushPreRollFrame(pcmFrame);
      }
      return {
        state: this.state,
        bargeInTriggered: false,
        utteranceCommitted: false,
      };
    }

    // 2. Idle state: accumulate pre-roll and detect speech onset
    if (this.state === 'idle') {
      if (vadProb >= this.vadThreshold) {
        this.speechAccumulatedMs += frameDurationMs;
        this.utteranceFrames.push(new Float32Array(pcmFrame));
        if (this.speechAccumulatedMs >= this.speechStartMs) {
          this.state = 'listening_utterance';
          this.utteranceFrames = [...this.preRollFrames, ...this.utteranceFrames];
          this.utteranceSpeechDurationMs = this.speechAccumulatedMs;
          this.silenceAccumulatedMs = 0;
          this.hooks.onStatusChange?.('listening', 'Speech started');
        }
      } else {
        this.speechAccumulatedMs = 0;
        this.utteranceFrames = [];
        this.pushPreRollFrame(pcmFrame);
      }
      return {
        state: this.state,
        bargeInTriggered: false,
        utteranceCommitted: false,
      };
    }

    // 3. Actively capturing user utterance
    if (this.state === 'listening_utterance') {
      this.utteranceFrames.push(new Float32Array(pcmFrame));
      if (vadProb >= this.vadThreshold) {
        this.utteranceSpeechDurationMs += frameDurationMs;
        this.silenceAccumulatedMs = 0;
      } else {
        this.silenceAccumulatedMs += frameDurationMs;
        if (this.silenceAccumulatedMs >= this.silenceEndTimeoutMs) {
          // End of utterance reached
          if (this.utteranceSpeechDurationMs < this.minUtteranceDurationMs) {
            // Discard short noise/click under ~300 ms
            this.utteranceFrames = [];
            this.speechAccumulatedMs = 0;
            this.silenceAccumulatedMs = 0;
            this.utteranceSpeechDurationMs = 0;
            this.state = 'idle';
            return {
              state: this.state,
              bargeInTriggered: false,
              utteranceCommitted: false,
            };
          }

          const finishedPcm = this.concatFrames(this.utteranceFrames);
          this.utteranceFrames = [];
          this.speechAccumulatedMs = 0;
          this.silenceAccumulatedMs = 0;
          this.utteranceSpeechDurationMs = 0;
          this.state = 'transcribing';
          this.hooks.onStatusChange?.('thinking', 'Transcribing utterance');
          this.hooks.onUtteranceFinished?.(finishedPcm);
          return {
            state: this.state,
            bargeInTriggered: false,
            utteranceCommitted: true,
          };
        }
      }
    }

    return {
      state: this.state,
      bargeInTriggered: false,
      utteranceCommitted: false,
    };
  }

  private pushHistoryMessage(msg: LocalChatHistoryMessage): void {
    this.history.push(msg);
    const maxMessages = this.maxHistoryTurns * 2;
    if (this.history.length > maxMessages) {
      this.history = this.history.slice(this.history.length - maxMessages);
    }
  }

  public commitUserTranscript(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.pushHistoryMessage({
      role: 'user',
      content: clean,
      timestamp: Date.now(),
    });
  }

  public recordUserUtteranceInHistory(text: string): void {
    this.commitUserTranscript(text);
  }

  private cancelledTurnIds = new Set<number>();

  public getActiveTurnId(): number {
    return this.activeTurnId;
  }

  public isTurnCancelled(turnId: number): boolean {
    return this.cancelledTurnIds.has(turnId) || turnId !== this.activeTurnId;
  }

  public beginAssistantThinking(): number {
    this.activeTurnId += 1;
    this.currentTurnSpokenSentences = [];
    this.state = 'thinking';
    this.hooks.onStatusChange?.('thinking');
    return this.activeTurnId;
  }

  public beginAssistantSpeaking(): void {
    this.currentTurnSpokenSentences = [];
    this.bargeInAccumulatedMs = 0;
    this.bargeInFrames = [];
    this.state = 'speaking';
    this.hooks.onStatusChange?.('speaking');
  }

  /**
   * Executes the strict 3-step barge-in interruption sequence when native Android VAD
   * detects sustained user speech over Sierra's output:
   * 1. stopAndFlushAudioPlayback()
   * 2. cancelLlmGeneration()
   * 3. cancelTtsAndEmptyQueue()
   * Records only the already-spoken sentences in chat history (interrupted: true)
   * and marks the turn cancelled so no subsequent sentences from that turn can ever play.
   */
  public handleNativeBargeIn(
    interruptedTurnId = this.activeTurnId,
    sustainedSpeechMs = this.bargeInSustainedMs,
    effectiveThreshold = Math.min(0.95, this.bargeInThreshold + this.speakerEchoMargin),
  ): { spokenText: string; interruptedTurnId: number } {
    const targetTurn = interruptedTurnId || this.activeTurnId;
    if (this.cancelledTurnIds.has(targetTurn) && this.state === 'listening_utterance') {
      return { spokenText: '', interruptedTurnId: targetTurn };
    }
    this.cancelledTurnIds.add(targetTurn);
    this.cancelledTurnIds.add(this.activeTurnId);
    this.activeTurnId += 1;

    // (1) Stop and flush audio playback
    this.hooks.stopAndFlushAudioPlayback();
    // (2) Cancel LLM generation
    this.hooks.cancelLlmGeneration();
    // (3) Cancel TTS and empty its queue
    this.hooks.cancelTtsAndEmptyQueue();

    const spokenPrefix = this.currentTurnSpokenSentences.join(' ').trim();
    if (spokenPrefix) {
      this.pushHistoryMessage({
        role: 'assistant',
        content: spokenPrefix,
        interrupted: true,
        timestamp: Date.now(),
      });
    }
    this.currentTurnSpokenSentences = [];
    this.bargeInFrames = [];
    this.bargeInAccumulatedMs = 0;
    this.state = 'listening_utterance';

    if (this.hooks.onBargeInTriggered) {
      this.hooks.onBargeInTriggered({
        spokenText: spokenPrefix,
        interruptedTurnId: targetTurn,
        sustainedSpeechMs,
        effectiveThreshold,
      });
    }
    this.hooks.onStatusChange?.('interrupted', 'User barge-in');
    return { spokenText: spokenPrefix, interruptedTurnId: targetTurn };
  }

  public markSentencePlaybackStarted(_sentence: string, turnId?: number): void {
    if (turnId !== undefined && this.isTurnCancelled(turnId)) return;
    if (this.state !== 'speaking') {
      this.state = 'speaking';
      this.hooks.onStatusChange?.('speaking');
    }
  }

  public recordSentenceSpoken(sentence: string): void {
    const clean = sentence.trim();
    if (clean) {
      this.currentTurnSpokenSentences.push(clean);
    }
  }

  public markSentencePlaybackCompleted(sentence: string, turnId?: number): void {
    if (turnId !== undefined && this.isTurnCancelled(turnId)) return;
    this.recordSentenceSpoken(sentence);
  }

  public finishAssistantSpeaking(): void {
    const fullSpoken = this.currentTurnSpokenSentences.join(' ').trim();
    if (fullSpoken) {
      this.pushHistoryMessage({
        role: 'assistant',
        content: fullSpoken,
        interrupted: false,
        timestamp: Date.now(),
      });
    }
    this.currentTurnSpokenSentences = [];
    this.state = 'idle';
    this.hooks.onStatusChange?.('listening');
  }

  public completeAssistantTurn(turnId?: number): void {
    if (turnId !== undefined && this.isTurnCancelled(turnId)) return;
    this.finishAssistantSpeaking();
  }

  public getHistory(): LocalChatHistoryMessage[] {
    return [...this.history];
  }

  public getChatHistory(): LocalChatHistoryMessage[] {
    return this.getHistory();
  }
}

/**
 * Local Model Download Manager state & HTTP Range resume logic.
 */
export interface DownloadEntryProgress {
  modelId: string;
  status: LocalModelDownloadItemState;
  downloadedBytes: number;
  totalBytes: number;
  retryCount: number;
  sha256Verified: boolean;
  checksumUnverified?: boolean;
  expectedSha256?: string | null;
  actualSha256?: string;
  badFilePath?: string;
  error?: string;
}

export class LocalModelDownloadManager {
  private states: Record<string, DownloadEntryProgress> = {};

  constructor(modelIds: string[] = Object.keys(LOCAL_MODEL_CATALOG)) {
    for (const id of modelIds) {
      const spec = LOCAL_MODEL_CATALOG[id];
      this.states[id] = {
        modelId: id,
        status: 'not_downloaded',
        downloadedBytes: 0,
        totalBytes: spec?.sizeBytes || 0,
        retryCount: 0,
        sha256Verified: false,
      };
    }
  }

  public evaluateDownloadPreflight(params: {
    isWifi: boolean;
    freeBytes: number;
    selectedIds: string[];
  }): {
    wifiWarning: boolean;
    lowStorageWarning: boolean;
    requiredBytes: number;
  } {
    const requiredBytes = params.selectedIds.reduce(
      (acc, id) => acc + (LOCAL_MODEL_CATALOG[id]?.sizeBytes || 0),
      0,
    );
    const res = evaluateDownloadPreflight({
      requiredBytes,
      freeStorageBytes: params.freeBytes,
      isWifi: params.isWifi,
    });
    return {
      wifiWarning: Boolean(res.wifiWarning),
      lowStorageWarning: res.lowStorageWarning,
      requiredBytes,
    };
  }

  public getState(modelId: string): DownloadEntryProgress {
    if (!this.states[modelId]) {
      const spec = LOCAL_MODEL_CATALOG[modelId];
      this.states[modelId] = {
        modelId,
        status: 'not_downloaded',
        downloadedBytes: 0,
        totalBytes: spec?.sizeBytes || 0,
        retryCount: 0,
        sha256Verified: false,
      };
    }
    return { ...this.states[modelId] };
  }

  public buildResumeHttpHeaders(modelId: string): Record<string, string> {
    const st = this.getState(modelId);
    if (st.downloadedBytes > 0) {
      return {
        Range: `bytes=${st.downloadedBytes}-`,
      };
    }
    return {};
  }

  public startOrResume(modelId: string): { resumeFromByte: number; headers: Record<string, string> } {
    const st = this.getState(modelId);
    const headers = this.buildResumeHttpHeaders(modelId);
    this.states[modelId] = {
      ...st,
      status: 'downloading',
      error: undefined,
    };
    return {
      resumeFromByte: st.downloadedBytes,
      headers,
    };
  }

  public onChunkReceived(modelId: string, chunkBytes: number, totalBytes?: number): DownloadEntryProgress {
    const st = this.getState(modelId);
    const nextDownloaded = st.downloadedBytes + Math.max(0, chunkBytes);
    this.states[modelId] = {
      ...st,
      status: 'downloading',
      downloadedBytes: nextDownloaded,
      totalBytes: totalBytes ?? st.totalBytes,
    };
    return this.getState(modelId);
  }

  public pause(modelId: string): DownloadEntryProgress {
    const st = this.getState(modelId);
    this.states[modelId] = {
      ...st,
      status: 'paused',
    };
    return this.getState(modelId);
  }

  public retry(modelId: string): { retryCount: number; resumeFromByte: number } {
    const st = this.getState(modelId);
    const nextRetry = st.retryCount + 1;
    this.states[modelId] = {
      ...st,
      status: 'downloading',
      retryCount: nextRetry,
      error: undefined,
    };
    return {
      retryCount: nextRetry,
      resumeFromByte: st.downloadedBytes,
    };
  }

  public verifyAndComplete(modelId: string, actualSha256: string | null, actualSizeBytes?: number): boolean {
    const st = this.getState(modelId);
    const spec = LOCAL_MODEL_CATALOG[modelId];
    const filename = spec?.filename || modelId;
    const expectedSize = spec?.sizeBytes || st.totalBytes || 0;
    const observedSize = actualSizeBytes ?? st.downloadedBytes;
    const expected = spec?.sha256 ? spec.sha256.trim().toLowerCase() : null;
    const actual = actualSha256 ? actualSha256.trim().toLowerCase() : '';

    // If hash is null / unconfirmed, verify by exact byte size only and log "checksum unverified"
    if (!expected) {
      if (expectedSize > 0 && observedSize !== expectedSize) {
        const badPath = `${filename}.bad`;
        const sizeErr = `Exact byte size mismatch for ${filename}: expected ${expectedSize} bytes, got ${observedSize} bytes (kept as ${badPath})`;
        addDebugLog('LocalDownload:SizeMismatch', sizeErr);
        this.states[modelId] = {
          ...st,
          status: 'error',
          downloadedBytes: 0,
          sha256Verified: false,
          checksumUnverified: true,
          badFilePath: badPath,
          error: sizeErr,
        };
        return false;
      }
      addDebugLog(
        'LocalDownload:ChecksumUnverified',
        `checksum unverified for ${filename} (verified by exact byte size: ${observedSize} bytes)`,
      );
      this.states[modelId] = {
        ...st,
        status: 'ready',
        downloadedBytes: expectedSize || observedSize,
        sha256Verified: false,
        checksumUnverified: true,
        error: undefined,
      };
      return true;
    }

    if (actual !== expected) {
      const badPath = `${filename}.bad`;
      const fullErr = `SHA-256 checksum mismatch for ${filename}: expected ${expected}, got ${actual} (kept as ${badPath})`;
      addDebugLog('LocalDownload:HashMismatch', fullErr);
      this.states[modelId] = {
        ...st,
        status: 'error',
        downloadedBytes: 0,
        sha256Verified: false,
        expectedSha256: expected,
        actualSha256: actual,
        badFilePath: badPath,
        error: fullErr,
      };
      return false;
    }

    this.states[modelId] = {
      ...st,
      status: 'ready',
      downloadedBytes: st.totalBytes || st.downloadedBytes,
      sha256Verified: true,
      checksumUnverified: false,
      expectedSha256: expected,
      actualSha256: actual,
      error: undefined,
    };
    return true;
  }

  public deleteAll(): void {
    for (const id of Object.keys(this.states)) {
      const spec = LOCAL_MODEL_CATALOG[id];
      this.states[id] = {
        modelId: id,
        status: 'not_downloaded',
        downloadedBytes: 0,
        totalBytes: spec?.sizeBytes || 0,
        retryCount: 0,
        sha256Verified: false,
        checksumUnverified: false,
        badFilePath: undefined,
        error: undefined,
      };
    }
  }
}

/**
 * Swappable Local TTS Engine Interface + Sequential TTS Queue Coordinator
 */
export interface SynthesizedAudioChunk {
  sentence?: string;
  pcm16?: Int16Array;
  pcmBase64?: string;
  sampleRate: number;
}

export interface LocalTtsEngine {
  readonly id: LocalTtsEngineId;
  isAvailable(): Promise<boolean>;
  synthesizeSentence(sentence: string): Promise<SynthesizedAudioChunk>;
  stop(): Promise<void>;
}

export class PiperLocalTtsEngine implements LocalTtsEngine {
  public readonly id: LocalTtsEngineId = 'piper';

  public async isAvailable(): Promise<boolean> {
    return Capacitor.isNativePlatform();
  }

  public async synthesizeSentence(sentence: string): Promise<SynthesizedAudioChunk> {
    const plugin = getSierraLocalVoicePlugin();
    const res = await plugin.synthesizePiperSentence({ sentence });
    if (res?.ok && res.pcmBase64) {
      return {
        sentence,
        pcmBase64: res.pcmBase64,
        sampleRate: res.sampleRate || 22050,
      };
    }
    throw new Error(res?.reason || 'Piper synthesis unavailable');
  }

  public async stop(): Promise<void> {
    try {
      await getSierraLocalVoicePlugin().stopAudioPlayback();
    } catch {}
  }
}

export class AndroidSystemLocalTtsEngine implements LocalTtsEngine {
  public readonly id: LocalTtsEngineId = 'android_tts';

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async synthesizeSentence(sentence: string): Promise<SynthesizedAudioChunk> {
    return {
      sentence,
      sampleRate: 22050,
    };
  }

  public async stop(): Promise<void> {
    try {
      if (Capacitor.isNativePlatform()) {
        await TextToSpeech.stop();
      }
    } catch {}
  }
}

export interface LocalTtsQueueCoordinatorOptions {
  primaryEngine: LocalTtsEngine;
  fallbackEngine?: LocalTtsEngine;
  playChunkFn: (chunk: SynthesizedAudioChunk, turnId: number) => Promise<void>;
  onSentenceStarted?: (sentence: string, index: number, turnId: number) => void;
  onSentenceFinished?: (sentence: string, index: number, turnId: number) => void;
  onQueueDrained?: (turnId: number) => void;
}

/**
 * Guarantees that synthesis for sentence N+1 can overlap generation while audio playback
 * strictly happens in sequential order (sentence N always finishes playing before sentence N+1 starts).
 */
export class LocalTtsQueueCoordinator {
  private readonly primaryEngine: LocalTtsEngine;
  private readonly fallbackEngine?: LocalTtsEngine;
  private readonly playChunkFn: (chunk: SynthesizedAudioChunk, turnId: number) => Promise<void>;
  private readonly onSentenceStarted?: (sentence: string, index: number, turnId: number) => void;
  private readonly onSentenceFinished?: (sentence: string, index: number, turnId: number) => void;
  private readonly onQueueDrained?: (turnId: number) => void;

  private activeTurnId = 0;
  private cancelledTurnIds = new Set<number>();
  private sentenceCounter = 0;
  private playbackChain: Promise<void> = Promise.resolve();
  private pendingCount = 0;

  constructor(
    engineOrOptions: LocalTtsEngine | LocalTtsQueueCoordinatorOptions,
    legacyPlayFn?: (pcm16: Int16Array, sampleRate: number, sentenceText: string) => Promise<void>,
    legacyOnSpoken?: (sentenceText: string) => void,
  ) {
    if ('primaryEngine' in engineOrOptions) {
      this.primaryEngine = engineOrOptions.primaryEngine;
      this.fallbackEngine = engineOrOptions.fallbackEngine;
      this.playChunkFn = engineOrOptions.playChunkFn;
      this.onSentenceStarted = engineOrOptions.onSentenceStarted;
      this.onSentenceFinished = engineOrOptions.onSentenceFinished;
      this.onQueueDrained = engineOrOptions.onQueueDrained;
    } else {
      this.primaryEngine = engineOrOptions;
      this.playChunkFn = async (chunk) => {
        if (legacyPlayFn) {
          await legacyPlayFn(chunk.pcm16 || new Int16Array(0), chunk.sampleRate, chunk.sentence || '');
        }
      };
      this.onSentenceFinished = (sentence) => {
        legacyOnSpoken?.(sentence);
      };
    }
  }

  public beginTurn(turnId: number): void {
    this.activeTurnId = turnId;
    this.sentenceCounter = 0;
    this.pendingCount = 0;
    this.playbackChain = Promise.resolve();
  }

  public isTurnCancelled(turnId: number): boolean {
    return this.cancelledTurnIds.has(turnId) || turnId !== this.activeTurnId;
  }

  public enqueueSentence(sentence: string, turnId = this.activeTurnId): Promise<void> {
    if (this.isTurnCancelled(turnId)) {
      return Promise.resolve();
    }
    const clean = sanitizeSpokenSentence(sentence);
    if (!clean) return Promise.resolve();

    const capturedTurnId = turnId;
    const idx = ++this.sentenceCounter;
    this.pendingCount++;

    // Start synthesis immediately in parallel so synthesis of N+1 overlaps playback of N
    const synthesisPromise: Promise<SynthesizedAudioChunk> = (async () => {
      if (this.isTurnCancelled(capturedTurnId)) {
        return { sentence: clean, sampleRate: 22050 };
      }
      try {
        return await this.primaryEngine.synthesizeSentence(clean);
      } catch {
        if (this.fallbackEngine) {
          return await this.fallbackEngine.synthesizeSentence(clean);
        }
        return { sentence: clean, sampleRate: 22050 };
      }
    })();

    // Chain playback strictly in sequential order
    const nextStep = this.playbackChain.then(async () => {
      if (this.isTurnCancelled(capturedTurnId)) return;
      const chunk = await synthesisPromise;
      if (this.isTurnCancelled(capturedTurnId)) return;

      this.onSentenceStarted?.(clean, idx, capturedTurnId);
      await this.playChunkFn({ ...chunk, sentence: clean }, capturedTurnId);
      if (this.isTurnCancelled(capturedTurnId)) return;
      this.onSentenceFinished?.(clean, idx, capturedTurnId);
    });

    this.playbackChain = nextStep
      .catch(() => {})
      .finally(() => {
        if (!this.isTurnCancelled(capturedTurnId)) {
          this.pendingCount = Math.max(0, this.pendingCount - 1);
          if (this.pendingCount === 0) {
            this.onQueueDrained?.(capturedTurnId);
          }
        }
      });

    return this.playbackChain;
  }

  public async cancelAndClear(turnId?: number): Promise<void> {
    if (turnId !== undefined) {
      this.cancelledTurnIds.add(turnId);
    }
    this.cancelledTurnIds.add(this.activeTurnId);
    this.activeTurnId += 1;
    this.pendingCount = 0;
    this.playbackChain = Promise.resolve();

    try {
      if (Capacitor.isNativePlatform()) {
        await TextToSpeech.stop();
      }
    } catch {}
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    await this.primaryEngine.stop().catch(() => {});
    if (this.fallbackEngine) {
      await this.fallbackEngine.stop().catch(() => {});
    }
  }
}

/**
 * Builds the full conversation prompt using Sierra's existing system prompt, persona,
 * local memory summaries, honesty rules, and 18+ content mode setting, plus the spoken
 * conversational reply constraint and the model's exact chat template (Llama 3 or ChatML).
 */
export function buildLocalConversationPrompt(params: {
  personaId: PersonaId;
  contentMode: ContentMode;
  identity: CompanionIdentity;
  chatTemplate: LocalChatTemplateId;
  history?: LocalChatHistoryMessage[];
  turns?: LocalChatHistoryMessage[];
  userUtterance?: string;
  userMessage?: string;
  customDirectives?: string;
  injectMemory?: boolean;
}): string {
  const memoryEnabled =
    params.injectMemory !== undefined ? Boolean(params.injectMemory) : isMemoryInjectionEnabled();

  const baseSystemPrompt = buildSierraSystemInstruction(
    params.personaId,
    params.contentMode,
    params.customDirectives,
    'en-US',
    params.identity,
    undefined,
    undefined,
    undefined,
    {
      injectMemory: memoryEnabled,
      maxSummaries: MAX_INJECTED_MEMORY_SUMMARIES,
      maxMemoryChars: MAX_INJECTED_MEMORY_CHARS,
      omitCloudToolSchemas: true,
    },
  );

  const spokenReplyDirective = `\n\n[LOCAL ON-DEVICE VOICE CONVERSATION RULES]
- You are running 100% offline on the user's phone in a real-time spoken voice conversation.
- Keep your replies short, natural, warm, and conversational (typically 1 to 3 spoken sentences).
- NEVER use markdown formatting, asterisks, bullet lists, numbered lists, code blocks, or emojis.
- Speak directly as ${params.identity === 'tyler' ? 'Tyler' : 'Sierra'}.`;

  const fullSystem = `${baseSystemPrompt}${spokenReplyDirective}`;
  const historyList = (params.history ?? params.turns ?? []).slice(-12);
  const latestUser = (params.userUtterance ?? params.userMessage ?? '').trim();

  let out = '';
  if (params.chatTemplate === 'llama3') {
    out = `<|begin_of_text|><|start_header_id|>system<|end_header_id|>\n\n${fullSystem}<|eot_id|>`;
    for (const msg of historyList) {
      out += `<|start_header_id|>${msg.role}<|end_header_id|>\n\n${msg.content}<|eot_id|>`;
    }
    if (
      latestUser &&
      (historyList.length === 0 || historyList[historyList.length - 1].content !== latestUser)
    ) {
      out += `<|start_header_id|>user<|end_header_id|>\n\n${latestUser}<|eot_id|>`;
    }
    out += `<|start_header_id|>assistant<|end_header_id|>\n\n`;
  } else {
    // Default to ChatML (<|im_start|>...<|im_end|>)
    out = `<|im_start|>system\n${fullSystem}<|im_end|>\n`;
    for (const msg of historyList) {
      out += `<|im_start|>${msg.role}\n${msg.content}<|im_end|>\n`;
    }
    if (
      latestUser &&
      (historyList.length === 0 || historyList[historyList.length - 1].content !== latestUser)
    ) {
      out += `<|im_start|>user\n${latestUser}<|im_end|>\n`;
    }
    out += `<|im_start|>assistant\n`;
  }

  addDebugLog(
    'LocalLLM:PromptBuilt',
    `Final prompt length: ${out.length} chars (chatTemplate=${params.chatTemplate}, memoryInjection=${memoryEnabled ? 'ON (max 3 / 600 chars)' : 'OFF'}, historyMessages=${historyList.length})`,
  );
  return out;
}

/**
 * Native Capacitor Plugin interface for SierraLocalVoice (`LocalVoicePlugin.java`).
 */
export interface SierraLocalVoicePluginInterface {
  getStorageAndNetworkStatus(): Promise<{
    ok: boolean;
    isWifi: boolean;
    freeStorageBytes: number;
    modelsDirPath?: string;
  }>;
  getModelsStatus(options: {
    models: Array<{ id: string; filename: string; sizeBytes: number; sha256: string | null }>;
  }): Promise<{
    ok: boolean;
    models: Record<
      string,
      {
        downloaded: boolean;
        partialBytes: number;
        sizeBytes: number;
        path?: string;
        hasBadFile?: boolean;
      }
    >;
  }>;
  downloadModel(options: {
    modelId: string;
    filename: string;
    downloadUrl: string;
    expectedSizeBytes: number;
    expectedSha256: string | null;
  }): Promise<{
    ok: boolean;
    state: LocalModelDownloadItemState;
    downloadedBytes: number;
    sha256Verified?: boolean;
    checksumUnverified?: boolean;
    expectedSha256?: string;
    actualSha256?: string;
    badFilePath?: string;
    reason?: string;
  }>;
  pauseDownload(options: { modelId: string }): Promise<{ ok: boolean }>;
  deleteModels(): Promise<{ ok: boolean; deletedCount: number; freedBytes: number }>;
  loadModels(options: {
    llmFilename: string;
    whisperFilename: string;
    vadFilename: string;
    piperFilename?: string;
    piperConfigFilename?: string;
    ttsEngine: LocalTtsEngineId;
    chatTemplate: LocalChatTemplateId;
  }): Promise<{
    ok: boolean;
    oom?: boolean;
    reason?: string;
    activeTtsEngine?: LocalTtsEngineId;
    inferenceThreads?: number;
    selfTestText?: string;
    selfTestTokensPerSec?: number;
    selfTestElapsedMs?: number;
    lastNativeError?: string;
  }>;
  unloadModels(): Promise<{ ok: boolean }>;
  startLocalSession(options: {
    silenceTimeoutMs: number;
    minUtteranceMs: number;
    preRollMs: number;
    bargeInSustainedMs: number;
    bargeInThreshold: number;
    bargeInSpeakerBoost: number;
    ttsEngine: LocalTtsEngineId;
    chatTemplate: LocalChatTemplateId;
    systemPrompt: string;
  }): Promise<{
    ok: boolean;
    activeTtsEngine?: LocalTtsEngineId;
    inferenceThreads?: number;
    reason?: string;
  }>;
  stopLocalSession(): Promise<{ ok: boolean }>;
  interruptTurn(): Promise<{ ok: boolean }>;
  setSpeakingState(options: { speaking: boolean; turnId?: number }): Promise<{ ok: boolean }>;
  generateLocalReply(options: {
    turnId: number;
    prompt: string;
    userUtterance: string;
    chatTemplate: LocalChatTemplateId;
    ttsEngine: LocalTtsEngineId;
    maxTokens?: number;
  }): Promise<{
    ok: boolean;
    replyText: string;
    tokensPerSec: number;
    timeToFirstAudioMs: number;
    totalLatencyMs: number;
    generatedTokens?: number;
    interrupted?: boolean;
    stopReason?: string;
    lastNativeError?: string;
    reason?: string;
  }>;
  synthesizePiperSentence(options: { sentence: string }): Promise<{
    ok: boolean;
    pcmBase64?: string;
    sampleRate?: number;
    activeTtsEngine?: LocalTtsEngineId;
    reason?: string;
  }>;
  stopAudioPlayback(): Promise<{ ok: boolean }>;
  getMemoryAndSpeedStats(): Promise<LocalVoiceMemoryAndSpeedStats>;
  addListener(
    eventName: string,
    listenerFunc: (event: any) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeSierraLocalVoice = registerPlugin<SierraLocalVoicePluginInterface>('SierraLocalVoice');

let testLocalVoicePluginOverride: SierraLocalVoicePluginInterface | null = null;

export function __setLocalVoicePluginForTests(plugin: SierraLocalVoicePluginInterface | null): void {
  testLocalVoicePluginOverride = plugin;
}

export function getSierraLocalVoicePlugin(): SierraLocalVoicePluginInterface {
  if (testLocalVoicePluginOverride) return testLocalVoicePluginOverride;
  if (Capacitor.isNativePlatform()) {
    return NativeSierraLocalVoice;
  }
  // Browser / non-Android fallback so UI renders cleanly in web preview
  return {
    async getStorageAndNetworkStatus() {
      return {
        ok: true,
        isWifi: true,
        freeStorageBytes: 32 * 1024 * 1024 * 1024,
      };
    },
    async getModelsStatus({ models }) {
      const out: Record<string, { downloaded: boolean; partialBytes: number; sizeBytes: number }> = {};
      for (const m of models || []) {
        out[m.id] = { downloaded: false, partialBytes: 0, sizeBytes: m.sizeBytes };
      }
      return { ok: true, models: out };
    },
    async downloadModel() {
      return {
        ok: false,
        state: 'error',
        downloadedBytes: 0,
        reason: 'Local on-phone model download requires the Android app runtime.',
      };
    },
    async pauseDownload() {
      return { ok: true };
    },
    async deleteModels() {
      return { ok: true, deletedCount: 0, freedBytes: 0 };
    },
    async loadModels() {
      return { ok: false, reason: 'Local JNI inference requires the Android app runtime.' };
    },
    async unloadModels() {
      return { ok: true };
    },
    async startLocalSession() {
      return { ok: false, reason: 'Local audio pipeline requires the Android app runtime.' };
    },
    async stopLocalSession() {
      return { ok: true };
    },
    async interruptTurn() {
      return { ok: true };
    },
    async setSpeakingState() {
      return { ok: true };
    },
    async generateLocalReply() {
      return {
        ok: false,
        replyText: '',
        tokensPerSec: 0,
        timeToFirstAudioMs: 0,
        totalLatencyMs: 0,
        reason: 'Local LLM requires Android runtime.',
      };
    },
    async synthesizePiperSentence() {
      return { ok: false, activeTtsEngine: 'android_tts', reason: 'Piper ONNX requires Android runtime.' };
    },
    async stopAudioPlayback() {
      return { ok: true };
    },
    async getMemoryAndSpeedStats() {
      return {
        usedRamMb: 0,
        availableRamMb: 8192,
        totalRamMb: 12288,
        tokensPerSec: 0,
        timeToFirstAudioMs: 0,
        lastTurnLatencyMs: 0,
        thermalStatus: 'none',
        modelLoaded: false,
      };
    },
    async addListener() {
      return { remove: async () => {} };
    },
  };
}
