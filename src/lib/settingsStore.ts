import { useSyncExternalStore } from 'react';
import { addDebugLog } from './debugLogStore';
import { loadNonSecretStateFromNative, syncNonSecretStateToNative } from './emailTools';

export const STORAGE_KEY_UNIFIED_SETTINGS = 'omni_unified_settings_v1';

export const LEGACY_SETTINGS_STORAGE_KEYS = [
  'omni_active_provider',
  'sierra_explicit_chat_provider_v1',
  'omni_providers_config',
  'omni_provider_keys',
  'sierra_openrouter_api_key',
  'sierra_openrouter_model_settings_v1',
  'sierra_text_model',
  'sierra_text_custom_model',
  'sierra_model_gemini',
  'sierra_live_voice_provider',
  'sierra_live_voice_model',
  'sierra_live_voice_custom_model',
  'sierra_live_voice_endpoint',
  'sierra_gemini_thinking_level',
  'sierra_content_mode',
  'sierra_audio_output_mode',
  'sierra_bargein_sensitivity',
  'sierra_local_voice_settings_v1',
  'sierra_response_speed',
] as const;

export type ContentModeSetting = 'sfw' | 'mature';
export type ThinkingLevelSetting = 'LOW' | 'MEDIUM' | 'HIGH';
export type ResponseSpeedSetting = 'low' | 'medium' | 'high';
export type LiveVoiceProviderSetting = 'gemini' | 'local' | 'openrouter';
export type AudioOutputModeSetting = 'speaker' | 'headphones';
export type BargeInSensitivitySetting = 'low' | 'medium' | 'high';

export type LocalLlmPresetSetting = 'small' | 'default' | 'large' | 'custom';
export type WhisperModelPresetSetting = 'base.en' | 'tiny.en';

export interface UnifiedLocalVoiceSettings {
  llmPreset: LocalLlmPresetSetting;
  llmTier?: 'small' | 'default' | 'large' | 'custom';
  customGgufUrl: string;
  customGgufFilename?: string;
  customChatTemplate: 'llama3' | 'chatml';
  whisperSize: WhisperModelPresetSetting;
  ttsEngine: 'piper' | 'android_tts';
  silenceTimeoutMs: number;
  minUtteranceMs: number;
  preRollMs: number;
  bargeInSustainedMs: number;
  bargeInThreshold: number;
  bargeInSpeakerBoost: number;
  injectMemory: boolean;
}

export interface UnifiedProviderEntry {
  selectedModel: string;
  customModel: string;
  baseUrl: string;
  thinkingLevel?: ThinkingLevelSetting | null;
}

export interface UnifiedProviderKeys {
  gemini?: string;
  openrouter?: string;
  openai?: string;
  anthropic?: string;
  custom?: string;
}

export interface UnifiedSettings {
  version: 1;
  contentMode: ContentModeSetting;
  responseSpeed: ResponseSpeedSetting;
  keys: UnifiedProviderKeys;
  chat: {
    activeProvider: string;
    explicitProvider: string | null;
    providers: Record<string, UnifiedProviderEntry>;
  };
  live: {
    provider: LiveVoiceProviderSetting;
    geminiModel: string;
    geminiCustomModel: string;
    geminiWsUrl: string;
    thinkingLevel: ThinkingLevelSetting | null;
    openRouterModel: string;
    openRouterCustomSlug: string;
    openRouterTryFreeFirst: boolean;
    openRouterLastErrorText: string;
    openRouterLastErrorModel: string;
    audioOutputMode: AudioOutputModeSetting;
    bargeInSensitivity: BargeInSensitivitySetting;
    local: UnifiedLocalVoiceSettings;
  };
}

export const DEFAULT_OPENROUTER_PAID_MODEL =
  'cognitivecomputations/dolphin-mistral-24b-venice-edition';
export const DEFAULT_LIVE_GEMINI_MODEL = 'gemini-3.8-live';
export const DEFAULT_LIVE_GEMINI_WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

export const DEFAULT_UNIFIED_LOCAL_VOICE_SETTINGS: UnifiedLocalVoiceSettings = {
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

export const DEFAULT_UNIFIED_PROVIDERS: Record<string, UnifiedProviderEntry> = {
  gemini: {
    selectedModel: 'gemini-3.5-flash-lite',
    customModel: '',
    baseUrl: '',
  },
  openrouter: {
    selectedModel: DEFAULT_OPENROUTER_PAID_MODEL,
    customModel: '',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  openai: {
    selectedModel: 'gpt-4o',
    customModel: '',
    baseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    selectedModel: 'claude-3-7-sonnet-latest',
    customModel: '',
    baseUrl: 'https://api.anthropic.com',
  },
  custom: {
    selectedModel: 'llama-3.3-70b-versatile',
    customModel: '',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  ollama: {
    selectedModel: 'llama3.2',
    customModel: '',
    baseUrl: 'http://localhost:11434',
  },
};

export function createDefaultUnifiedSettings(): UnifiedSettings {
  return {
    version: 1,
    contentMode: 'sfw',
    responseSpeed: 'medium',
    keys: {},
    chat: {
      activeProvider: 'gemini',
      explicitProvider: null,
      providers: Object.fromEntries(
        Object.entries(DEFAULT_UNIFIED_PROVIDERS).map(([k, v]) => [k, { ...v }])
      ),
    },
    live: {
      provider: 'gemini',
      geminiModel: DEFAULT_LIVE_GEMINI_MODEL,
      geminiCustomModel: '',
      geminiWsUrl: DEFAULT_LIVE_GEMINI_WS_URL,
      thinkingLevel: null,
      openRouterModel: DEFAULT_OPENROUTER_PAID_MODEL,
      openRouterCustomSlug: '',
      openRouterTryFreeFirst: false,
      openRouterLastErrorText: '',
      openRouterLastErrorModel: '',
      audioOutputMode: 'speaker',
      bargeInSensitivity: 'medium',
      local: { ...DEFAULT_UNIFIED_LOCAL_VOICE_SETTINGS },
    },
  };
}

// Stable frozen-style default snapshot used by useSyncExternalStore when localStorage is empty
const DEFAULT_EMPTY_SNAPSHOT: UnifiedSettings = createDefaultUnifiedSettings();

export function normalizeOpenRouterApiKey(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();

  for (let i = 0; i < 3; i++) {
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'") && cleaned.length >= 2)
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    if (/^bearer\s+/i.test(cleaned)) {
      cleaned = cleaned.replace(/^bearer\s+/i, '').trim();
    }
  }

  return cleaned.replace(/[\r\n\t]+/g, '').trim();
}

export function normalizeProviderId(id: string | null | undefined): string {
  if (!id || typeof id !== 'string') return 'gemini';
  const trimmed = id.trim().toLowerCase();
  if (trimmed === 'google') return 'gemini';
  return trimmed || 'gemini';
}

function normalizeThinkingLevelOrNull(raw: unknown): ThinkingLevelSetting | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'LOW' || upper === 'MEDIUM' || upper === 'HIGH') {
    return upper;
  }
  return null;
}

function normalizeContentMode(raw: unknown): ContentModeSetting {
  return raw === 'mature' ? 'mature' : 'sfw';
}

function normalizeResponseSpeed(raw: unknown): ResponseSpeedSetting {
  return raw === 'low' || raw === 'high' ? raw : 'medium';
}

function normalizeLiveProvider(raw: unknown): LiveVoiceProviderSetting {
  if (raw === 'local' || raw === 'openrouter' || raw === 'gemini') return raw;
  return 'gemini';
}

function normalizeAudioOutputMode(raw: unknown): AudioOutputModeSetting {
  return raw === 'headphones' ? 'headphones' : 'speaker';
}

function normalizeBargeInSensitivity(raw: unknown): BargeInSensitivitySetting {
  if (raw === 'low' || raw === 'high') return raw;
  return 'medium';
}

function safeParseJson<T = Record<string, any>>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function normalizeUnifiedSettings(raw: Partial<UnifiedSettings> | null | undefined): UnifiedSettings {
  const base = createDefaultUnifiedSettings();
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  base.contentMode = normalizeContentMode(raw.contentMode);
  base.responseSpeed = normalizeResponseSpeed(raw.responseSpeed);

  const rawKeys = raw.keys && typeof raw.keys === 'object' ? raw.keys : {};
  const nextKeys: UnifiedProviderKeys = {};
  for (const k of ['gemini', 'openrouter', 'openai', 'anthropic', 'custom'] as const) {
    const val = rawKeys[k];
    if (typeof val === 'string') {
      const normalized = k === 'openrouter' ? normalizeOpenRouterApiKey(val) : val.trim();
      if (normalized) {
        nextKeys[k] = normalized;
      }
    }
  }
  base.keys = nextKeys;

  const rawChat = raw.chat && typeof raw.chat === 'object' ? raw.chat : ({} as any);
  const rawProviders =
    rawChat.providers && typeof rawChat.providers === 'object' ? rawChat.providers : {};

  for (const pid of Object.keys(DEFAULT_UNIFIED_PROVIDERS)) {
    const def = DEFAULT_UNIFIED_PROVIDERS[pid];
    const rp = rawProviders[pid] && typeof rawProviders[pid] === 'object' ? rawProviders[pid] : {};
    const entry: UnifiedProviderEntry = {
      selectedModel:
        typeof rp.selectedModel === 'string' && rp.selectedModel.trim()
          ? rp.selectedModel.trim()
          : def.selectedModel,
      customModel: typeof rp.customModel === 'string' ? rp.customModel.trim() : def.customModel,
      baseUrl:
        typeof rp.baseUrl === 'string' && rp.baseUrl.trim() ? rp.baseUrl.trim() : def.baseUrl,
    };
    const tLevel = normalizeThinkingLevelOrNull(rp.thinkingLevel);
    if (tLevel) {
      entry.thinkingLevel = tLevel;
    }
    base.chat.providers[pid] = entry;
  }

  for (const [pid, rp] of Object.entries(rawProviders)) {
    if (!base.chat.providers[pid] && rp && typeof rp === 'object') {
      base.chat.providers[pid] = {
        selectedModel:
          typeof (rp as any).selectedModel === 'string' ? (rp as any).selectedModel.trim() : '',
        customModel:
          typeof (rp as any).customModel === 'string' ? (rp as any).customModel.trim() : '',
        baseUrl: typeof (rp as any).baseUrl === 'string' ? (rp as any).baseUrl.trim() : '',
      };
    }
  }

  const candidateActive = normalizeProviderId(rawChat.activeProvider);
  base.chat.activeProvider = base.chat.providers[candidateActive] ? candidateActive : 'gemini';
  base.chat.explicitProvider =
    typeof rawChat.explicitProvider === 'string' && rawChat.explicitProvider.trim()
      ? normalizeProviderId(rawChat.explicitProvider)
      : null;

  const rawLive = raw.live && typeof raw.live === 'object' ? raw.live : ({} as any);
  base.live = {
    provider: normalizeLiveProvider(rawLive.provider),
    geminiModel:
      typeof rawLive.geminiModel === 'string' && rawLive.geminiModel.trim()
        ? rawLive.geminiModel.trim()
        : DEFAULT_LIVE_GEMINI_MODEL,
    geminiCustomModel:
      typeof rawLive.geminiCustomModel === 'string' ? rawLive.geminiCustomModel.trim() : '',
    geminiWsUrl:
      typeof rawLive.geminiWsUrl === 'string' && rawLive.geminiWsUrl.trim()
        ? rawLive.geminiWsUrl.trim()
        : DEFAULT_LIVE_GEMINI_WS_URL,
    thinkingLevel: normalizeThinkingLevelOrNull(rawLive.thinkingLevel),
    openRouterModel:
      typeof rawLive.openRouterModel === 'string' && rawLive.openRouterModel.trim()
        ? rawLive.openRouterModel.trim()
        : DEFAULT_OPENROUTER_PAID_MODEL,
    openRouterCustomSlug:
      typeof rawLive.openRouterCustomSlug === 'string'
        ? rawLive.openRouterCustomSlug.trim()
        : '',
    openRouterTryFreeFirst: Boolean(rawLive.openRouterTryFreeFirst),
    openRouterLastErrorText:
      typeof rawLive.openRouterLastErrorText === 'string'
        ? rawLive.openRouterLastErrorText
        : '',
    openRouterLastErrorModel:
      typeof rawLive.openRouterLastErrorModel === 'string'
        ? rawLive.openRouterLastErrorModel
        : '',
    audioOutputMode: normalizeAudioOutputMode(rawLive.audioOutputMode),
    bargeInSensitivity: normalizeBargeInSensitivity(rawLive.bargeInSensitivity),
    local: {
      ...DEFAULT_UNIFIED_LOCAL_VOICE_SETTINGS,
      ...(rawLive.local && typeof rawLive.local === 'object' ? rawLive.local : {}),
      injectMemory:
        typeof rawLive.local?.injectMemory === 'boolean'
          ? rawLive.local.injectMemory
          : DEFAULT_UNIFIED_LOCAL_VOICE_SETTINGS.injectMemory,
    },
  };

  return base;
}

function hasAnyLegacyKeyInStorage(): boolean {
  if (typeof localStorage === 'undefined') return false;
  for (const key of LEGACY_SETTINGS_STORAGE_KEYS) {
    if (localStorage.getItem(key) !== null) {
      return true;
    }
  }
  return false;
}

const subscribers = new Set<() => void>();
let lastRawSerialized: string | null = null;
let cachedSnapshot: UnifiedSettings = DEFAULT_EMPTY_SNAPSHOT;

function notifyAllSubscribers(extraEvents: string[] = []): void {
  for (const listener of subscribers) {
    try {
      listener();
    } catch {
      // Ignore individual subscriber callback errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('omni_unified_settings_updated'));
    for (const evtName of extraEvents) {
      window.dispatchEvent(new CustomEvent(evtName));
    }
  }
}

export function stripSecretsForBackup(settings: UnifiedSettings): UnifiedSettings {
  return {
    ...settings,
    keys: {},
  };
}

function persistUnifiedObject(next: UnifiedSettings, extraEvents: string[] = []): UnifiedSettings {
  const normalized = normalizeUnifiedSettings(next);
  const serialized = JSON.stringify(normalized);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_UNIFIED_SETTINGS, serialized);
  }
  lastRawSerialized = serialized;
  cachedSnapshot = normalized;

  // Persist non-secret settings to Android SharedPreferences so user preferences survive force-stop
  const nonSecretSerialized = JSON.stringify(stripSecretsForBackup(normalized));
  void syncNonSecretStateToNative(STORAGE_KEY_UNIFIED_SETTINGS, nonSecretSerialized);

  notifyAllSubscribers(extraEvents);
  return normalized;
}

function isLocalhostOllamaUrl(url?: string): boolean {
  const u = (url || '').trim().toLowerCase();
  if (!u) return true;
  return (
    u.includes('localhost:11434') ||
    u.includes('127.0.0.1:11434') ||
    u.includes('10.0.2.2:11434')
  );
}

/**
 * Consolidates all 19 legacy localStorage settings keys into STORAGE_KEY_UNIFIED_SETTINGS
 * (`omni_unified_settings_v1`) and deletes every legacy key afterward.
 */
export function migrateLegacySettingsIntoUnifiedStore(): UnifiedSettings {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_EMPTY_SNAPSHOT;
  }

  const existingUnifiedRaw = localStorage.getItem(STORAGE_KEY_UNIFIED_SETTINGS);
  const anyLegacy = hasAnyLegacyKeyInStorage();

  if (!anyLegacy && existingUnifiedRaw) {
    const parsed = normalizeUnifiedSettings(safeParseJson<UnifiedSettings>(existingUnifiedRaw));
    if (existingUnifiedRaw !== lastRawSerialized) {
      lastRawSerialized = existingUnifiedRaw;
      cachedSnapshot = parsed;
    }
    return cachedSnapshot;
  }

  if (!anyLegacy && !existingUnifiedRaw) {
    lastRawSerialized = null;
    cachedSnapshot = DEFAULT_EMPTY_SNAPSHOT;
    return DEFAULT_EMPTY_SNAPSHOT;
  }

  // Start from existing unified object (if present) or clean defaults, then fold legacy keys in
  const base = existingUnifiedRaw
    ? normalizeUnifiedSettings(safeParseJson<UnifiedSettings>(existingUnifiedRaw))
    : createDefaultUnifiedSettings();

  const legacyActiveProviderRaw = localStorage.getItem('omni_active_provider');
  const legacyExplicitProviderRaw = localStorage.getItem('sierra_explicit_chat_provider_v1');
  const legacyConfig = safeParseJson<Record<string, any>>(localStorage.getItem('omni_providers_config'));
  const legacyKeysMap = safeParseJson<Record<string, string>>(localStorage.getItem('omni_provider_keys'));
  const legacyOpenRouterKeyRaw = localStorage.getItem('sierra_openrouter_api_key');
  const legacyOrModelSettings = safeParseJson<Record<string, any>>(
    localStorage.getItem('sierra_openrouter_model_settings_v1')
  );
  const legacyTextModel = localStorage.getItem('sierra_text_model');
  const legacyTextCustomModel = localStorage.getItem('sierra_text_custom_model');
  const legacyGeminiModel = localStorage.getItem('sierra_model_gemini');
  const legacyLiveProvider = localStorage.getItem('sierra_live_voice_provider');
  const legacyLiveModel = localStorage.getItem('sierra_live_voice_model');
  const legacyLiveCustomModel = localStorage.getItem('sierra_live_voice_custom_model');
  const legacyLiveEndpoint = localStorage.getItem('sierra_live_voice_endpoint');
  const legacyThinkingLevel = localStorage.getItem('sierra_gemini_thinking_level');
  const legacyContentMode = localStorage.getItem('sierra_content_mode');
  const legacyAudioOutputMode = localStorage.getItem('sierra_audio_output_mode');
  const legacyBargeInSensitivity = localStorage.getItem('sierra_bargein_sensitivity');
  const legacyLocalVoice = safeParseJson<Record<string, any>>(
    localStorage.getItem('sierra_local_voice_settings_v1')
  );
  const legacyResponseSpeed = localStorage.getItem('sierra_response_speed');

  // 1. Keys (with strict OpenRouter precedence: sierra_openrouter_api_key > omni_providers_config.openrouter.apiKey > omni_provider_keys.openrouter > sk-or- in custom)
  if (legacyKeysMap) {
    for (const k of ['gemini', 'openai', 'anthropic', 'custom'] as const) {
      const val = typeof legacyKeysMap[k] === 'string' ? legacyKeysMap[k].trim() : '';
      if (val && !base.keys[k]) {
        base.keys[k] = val;
      }
    }
  }
  if (legacyConfig) {
    for (const k of ['gemini', 'openai', 'anthropic', 'custom'] as const) {
      const val = typeof legacyConfig[k]?.apiKey === 'string' ? legacyConfig[k].apiKey.trim() : '';
      if (val) {
        base.keys[k] = val;
      }
    }
  }

  const orKeyDirect = normalizeOpenRouterApiKey(legacyOpenRouterKeyRaw);
  const orKeyConfig = normalizeOpenRouterApiKey(legacyConfig?.openrouter?.apiKey);
  const orKeyMap = normalizeOpenRouterApiKey(legacyKeysMap?.openrouter);
  const customIsOr =
    typeof legacyConfig?.custom?.baseUrl === 'string' &&
    legacyConfig.custom.baseUrl.toLowerCase().includes('openrouter.ai');
  const customKeyNormalized = normalizeOpenRouterApiKey(legacyConfig?.custom?.apiKey);
  const orKeyCustom =
    (customIsOr || customKeyNormalized.startsWith('sk-or-')) ? customKeyNormalized : '';
  const mergedOrKey = orKeyDirect || orKeyConfig || orKeyMap || orKeyCustom;
  if (mergedOrKey) {
    base.keys.openrouter = mergedOrKey;
  }

  // 2. Provider configs
  if (legacyConfig) {
    for (const [pid, entry] of Object.entries(legacyConfig)) {
      if (!entry || typeof entry !== 'object') continue;
      const existing = base.chat.providers[pid] || {
        selectedModel: '',
        customModel: '',
        baseUrl: '',
      };
      if (typeof entry.selectedModel === 'string' && entry.selectedModel.trim()) {
        existing.selectedModel = entry.selectedModel.trim();
      }
      if (typeof entry.customModel === 'string') {
        existing.customModel = entry.customModel.trim();
      }
      if (typeof entry.baseUrl === 'string' && entry.baseUrl.trim()) {
        existing.baseUrl = entry.baseUrl.trim();
      }
      const tl = normalizeThinkingLevelOrNull(entry.thinkingLevel);
      if (tl) {
        existing.thinkingLevel = tl;
        if (pid === 'gemini') {
          base.live.thinkingLevel = tl;
        }
      }
      base.chat.providers[pid] = existing;
    }
  }

  if (legacyTextModel && legacyTextModel.trim()) {
    base.chat.providers.gemini.selectedModel = legacyTextModel.trim();
  } else if (legacyGeminiModel && legacyGeminiModel.trim()) {
    base.chat.providers.gemini.selectedModel = legacyGeminiModel.trim();
  }
  if (legacyTextCustomModel !== null) {
    base.chat.providers.gemini.customModel = legacyTextCustomModel.trim();
  }

  // 3. OpenRouter Live / fallback model settings
  if (legacyOrModelSettings) {
    if (typeof legacyOrModelSettings.selectedModel === 'string' && legacyOrModelSettings.selectedModel.trim()) {
      base.live.openRouterModel = legacyOrModelSettings.selectedModel.trim();
      // If chat.openrouter wasn't explicitly set in omni_providers_config, keep aligned
      if (!legacyConfig?.openrouter?.selectedModel) {
        base.chat.providers.openrouter.selectedModel = legacyOrModelSettings.selectedModel.trim();
      }
    }
    const slug =
      (typeof legacyOrModelSettings.customModelSlug === 'string' && legacyOrModelSettings.customModelSlug.trim()) ||
      (typeof legacyOrModelSettings.customSlug === 'string' && legacyOrModelSettings.customSlug.trim()) ||
      '';
    if (slug) {
      base.live.openRouterCustomSlug = slug;
    }
    if (typeof legacyOrModelSettings.tryFreeFirst === 'boolean') {
      base.live.openRouterTryFreeFirst = legacyOrModelSettings.tryFreeFirst;
    }
    if (typeof legacyOrModelSettings.lastErrorText === 'string') {
      base.live.openRouterLastErrorText = legacyOrModelSettings.lastErrorText;
    }
    if (typeof legacyOrModelSettings.lastErrorModel === 'string') {
      base.live.openRouterLastErrorModel = legacyOrModelSettings.lastErrorModel;
    }
  }

  // 4. Active Chat Provider & stale localhost Ollama migration check
  if (legacyExplicitProviderRaw && legacyExplicitProviderRaw.trim()) {
    base.chat.explicitProvider = normalizeProviderId(legacyExplicitProviderRaw);
  }
  if (legacyActiveProviderRaw && legacyActiveProviderRaw.trim()) {
    base.chat.activeProvider = normalizeProviderId(legacyActiveProviderRaw);
  }

  const currentActive = base.chat.activeProvider;
  const ollamaCfg = base.chat.providers.ollama;
  if (
    currentActive === 'ollama' &&
    !base.chat.explicitProvider &&
    isLocalhostOllamaUrl(ollamaCfg?.baseUrl)
  ) {
    const fallbackProv = base.keys.openrouter ? 'openrouter' : 'gemini';
    base.chat.activeProvider = fallbackProv;
    addDebugLog(
      'Settings:Migration',
      `Detected stale unconfigured default Ollama provider (${ollamaCfg?.baseUrl || 'localhost'}); migrated active provider to "${fallbackProv}".`
    );
  }

  // 5. Live voice settings & general preferences
  if (legacyLiveProvider) {
    base.live.provider = normalizeLiveProvider(legacyLiveProvider);
  }
  if (legacyLiveModel && legacyLiveModel.trim()) {
    base.live.geminiModel = legacyLiveModel.trim();
  }
  if (legacyLiveCustomModel !== null) {
    base.live.geminiCustomModel = legacyLiveCustomModel.trim();
  }
  if (legacyLiveEndpoint && legacyLiveEndpoint.trim()) {
    base.live.geminiWsUrl = legacyLiveEndpoint.trim();
  }
  if (legacyThinkingLevel !== null) {
    const parsedTl = normalizeThinkingLevelOrNull(legacyThinkingLevel);
    if (parsedTl) {
      base.live.thinkingLevel = parsedTl;
    }
  }
  if (legacyContentMode) {
    base.contentMode = normalizeContentMode(legacyContentMode);
  }
  if (legacyAudioOutputMode) {
    base.live.audioOutputMode = normalizeAudioOutputMode(legacyAudioOutputMode);
  }
  if (legacyBargeInSensitivity) {
    base.live.bargeInSensitivity = normalizeBargeInSensitivity(legacyBargeInSensitivity);
  }
  if (legacyResponseSpeed) {
    base.responseSpeed = normalizeResponseSpeed(legacyResponseSpeed);
  }
  if (legacyLocalVoice) {
    base.live.local = {
      ...base.live.local,
      ...legacyLocalVoice,
    };
  }

  // Write consolidated single store & remove all legacy keys
  const normalized = normalizeUnifiedSettings(base);
  const serialized = JSON.stringify(normalized);
  localStorage.setItem(STORAGE_KEY_UNIFIED_SETTINGS, serialized);
  for (const key of LEGACY_SETTINGS_STORAGE_KEYS) {
    localStorage.removeItem(key);
  }
  lastRawSerialized = serialized;
  cachedSnapshot = normalized;

  const nonSecretSerialized = JSON.stringify(stripSecretsForBackup(normalized));
  void syncNonSecretStateToNative(STORAGE_KEY_UNIFIED_SETTINGS, nonSecretSerialized);

  return normalized;
}

/**
 * Single accessor returning the authoritative unified settings object.
 * Automatically folds in and removes legacy keys if present.
 */
export function getUnifiedSettings(): UnifiedSettings {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_EMPTY_SNAPSHOT;
  }
  const hasLegacy = hasAnyLegacyKeyInStorage();
  if (hasLegacy) {
    return migrateLegacySettingsIntoUnifiedStore();
  }
  const raw = localStorage.getItem(STORAGE_KEY_UNIFIED_SETTINGS);
  if (!raw) {
    lastRawSerialized = null;
    cachedSnapshot = DEFAULT_EMPTY_SNAPSHOT;
    return DEFAULT_EMPTY_SNAPSHOT;
  }
  if (raw === lastRawSerialized && cachedSnapshot) {
    return cachedSnapshot;
  }
  const parsed = normalizeUnifiedSettings(safeParseJson<UnifiedSettings>(raw));
  lastRawSerialized = raw;
  cachedSnapshot = parsed;
  return parsed;
}

/**
 * Atomically mutates and persists the unified settings object and notifies subscribers.
 */
export function updateUnifiedSettings(
  updater: (current: UnifiedSettings) => UnifiedSettings,
  extraEvents: string[] = []
): UnifiedSettings {
  const current = getUnifiedSettings();
  // Deep-clone current before passing to updater so callers can mutate drafts safely
  const draft: UnifiedSettings = normalizeUnifiedSettings(JSON.parse(JSON.stringify(current)));
  const updated = updater(draft);
  return persistUnifiedObject(updated, extraEvents);
}

/**
 * Hydrates non-secret unified settings from Android SharedPreferences backup while
 * keeping local API keys in localStorage intact.
 */
export async function hydrateUnifiedSettingsFromNative(): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  try {
    const existingRaw = localStorage.getItem(STORAGE_KEY_UNIFIED_SETTINGS);
    if (!existingRaw && !hasAnyLegacyKeyInStorage()) {
      const nativeRaw = await loadNonSecretStateFromNative(STORAGE_KEY_UNIFIED_SETTINGS);
      if (nativeRaw) {
        const parsed = normalizeUnifiedSettings(safeParseJson<UnifiedSettings>(nativeRaw));
        const currentKeys = getUnifiedSettings().keys;
        parsed.keys = { ...currentKeys };
        const serialized = JSON.stringify(parsed);
        localStorage.setItem(STORAGE_KEY_UNIFIED_SETTINGS, serialized);
        lastRawSerialized = serialized;
        cachedSnapshot = parsed;
        notifyAllSubscribers(['omni_providers_updated', 'sierra_live_model_updated']);
      }
    }
  } catch {
    // Non-fatal on web or when plugin is unavailable
  }
}

export function subscribeUnifiedSettings(listener: () => void): () => void {
  subscribers.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      subscribers.delete(listener);
    };
  }
  const handleStorage = (e: StorageEvent) => {
    if (!e.key || e.key === STORAGE_KEY_UNIFIED_SETTINGS) {
      listener();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    subscribers.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useUnifiedSettings(): UnifiedSettings {
  return useSyncExternalStore(
    subscribeUnifiedSettings,
    getUnifiedSettings,
    () => DEFAULT_EMPTY_SNAPSHOT
  );
}

export type OpenRouterKeyResolutionSource =
  | 'unifiedSettings:keys.openrouter'
  | 'env:process'
  | 'env:import_meta'
  | 'none';

export interface OpenRouterKeyResolution {
  apiKey: string;
  source: OpenRouterKeyResolutionSource;
  last4: string;
}

export function resolveOpenRouterKeyWithSourceFromStore(): OpenRouterKeyResolution {
  const settings = getUnifiedSettings();
  const storedKey = normalizeOpenRouterApiKey(settings.keys.openrouter);
  if (storedKey) {
    return {
      apiKey: storedKey,
      source: 'unifiedSettings:keys.openrouter',
      last4: storedKey.slice(-4) || 'none',
    };
  }

  const processEnvKey = normalizeOpenRouterApiKey(
    typeof process !== 'undefined' && process.env ? process.env.OPENROUTER_API_KEY : ''
  );
  if (processEnvKey) {
    return {
      apiKey: processEnvKey,
      source: 'env:process',
      last4: processEnvKey.slice(-4) || 'none',
    };
  }

  let importMetaKey = '';
  try {
    importMetaKey = normalizeOpenRouterApiKey((import.meta as any)?.env?.VITE_OPENROUTER_API_KEY);
  } catch {
    importMetaKey = '';
  }
  if (importMetaKey) {
    return {
      apiKey: importMetaKey,
      source: 'env:import_meta',
      last4: importMetaKey.slice(-4) || 'none',
    };
  }

  return {
    apiKey: '',
    source: 'none',
    last4: 'none',
  };
}

export function formatShortModelDisplayName(modelId: string): string {
  const trimmed = (modelId || '').trim();
  if (!trimmed) return 'Default';
  if (trimmed === DEFAULT_OPENROUTER_PAID_MODEL) {
    return 'Dolphin 24B';
  }
  const tail = trimmed.split('/').pop() || trimmed;
  return tail.length > 34 ? `${tail.slice(0, 31)}...` : tail;
}
