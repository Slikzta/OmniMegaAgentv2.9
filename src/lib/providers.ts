import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { isGeminiLiveModel, isGeminiLiveExtendedThinkingModel, testGeminiLiveWebSocket, streamGeminiLiveWebSocket } from './gemini';
import {
  ContentMode,
  SIERRA_SAFETY_SETTINGS,
  ThinkingLevel,
  getStoredGeminiThinkingLevel,
  validateThinkingLevel,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
  normalizeOpenRouterApiKey,
  resolveOpenRouterApiKeyWithSource,
} from './persona';
import { addDebugLog } from './debugLogStore';
import {
  OPENROUTER_DEFAULT_PAID_MODEL,
  OPENROUTER_CHAT_COMPLETIONS_ENDPOINT,
  getOpenRouterModelSettings,
  saveOpenRouterModelSettings,
  resolveEffectiveOpenRouterModel,
  fallbackToOpenRouterPaidDefault,
  parseOpenRouterErrorResponse,
  formatOpenRouterFreeModelLabel,
} from './openRouterLive';
import { getContentMode } from './contentModeStore';
import {
  ALL_GEMINI_MODELS,
  DEFAULT_TEXT_MODEL,
  getStoredTextCustomModel,
  setStoredTextCustomModel,
  setStoredTextModel,
  resolveFallbackApiModelId,
  logQuotaOrRateLimitError,
  isQuotaOrRateLimitError,
  doesModelSupportMapsGrounding,
  syncNonSecretStateToNative,
} from '../config/models';
import { getAllSierraFunctionDeclarations, executeSierraToolCall } from './toolRouter';

export type ProviderId = 'gemini' | 'openrouter' | 'openai' | 'anthropic' | 'custom' | 'ollama';

export const OLLAMA_UNREACHABLE_MESSAGE =
  'Ollama server not reachable from this phone. Switch provider or set an endpoint URL';

export const GEMINI_QUOTA_EXHAUSTED_MESSAGE = 'Gemini quota exhausted';

export function isGeminiQuotaExhaustedError(errOrMessage: unknown, statusCode?: number): boolean {
  if (statusCode === 429) return true;
  const msg =
    typeof errOrMessage === 'string'
      ? errOrMessage
      : (errOrMessage as any)?.message || String(errOrMessage || '');
  return (
    msg.toLowerCase().includes('gemini quota exhausted') ||
    isQuotaOrRateLimitError(msg, statusCode)
  );
}

export function isOllamaUnreachableFetchError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /failed to fetch|networkerror|load failed|econnrefused|err_connection_refused/i.test(msg);
}

export function formatOllamaConnectionError(err: unknown): string {
  if (isOllamaUnreachableFetchError(err)) {
    return OLLAMA_UNREACHABLE_MESSAGE;
  }
  return err instanceof Error ? err.message : String(err || OLLAMA_UNREACHABLE_MESSAGE);
}

/**
 * Ollama-unreachable fallback order:
 * 1. OpenRouter (if a key exists)
 * 2. Gemini
 */
export function resolveFallbackDefaultChatProvider(
  overrideKeys?: Record<string, string>,
): { provider: string; model: string } {
  const keys = overrideKeys || getNativeStoredKeys();
  const orKey = (
    overrideKeys
      ? overrideKeys.openrouter || ''
      : getOpenRouterApiKey() || keys.openrouter || ''
  ).trim();
  if (orKey) {
    return {
      provider: 'openrouter',
      model: resolveEffectiveOpenRouterModel(getOpenRouterModelSettings(), undefined, getContentMode()),
    };
  }
  return { provider: 'gemini', model: DEFAULT_TEXT_MODEL };
}

export type ResponseSpeedLevel = 'low' | 'medium' | 'high';
export const STORAGE_KEY_RESPONSE_SPEED = 'sierra_response_speed';

export function getResponseSpeed(): ResponseSpeedLevel {
  if (typeof localStorage === 'undefined') return 'medium';
  const raw = (localStorage.getItem(STORAGE_KEY_RESPONSE_SPEED) || '').toLowerCase();
  if (raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'medium';
}

export function setResponseSpeed(level: ResponseSpeedLevel): ResponseSpeedLevel {
  const safeLevel: ResponseSpeedLevel =
    level === 'low' || level === 'medium' || level === 'high' ? level : 'medium';
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_RESPONSE_SPEED, safeLevel);
  }
  return safeLevel;
}

/**
 * Checks whether the selected model and provider support response speed / thinking budget controls.
 */
export function doesModelSupportResponseSpeed(modelId?: string, providerId?: string): boolean {
  const prov = (providerId || getActiveProviderId() || 'gemini').toLowerCase();
  const m = (modelId || '').toLowerCase();
  if (prov === 'gemini') {
    if (isGeminiLiveModel(m)) return false;
    return m.includes('gemini-2.5') || m.includes('gemini-3') || m.includes('flash') || m.includes('pro');
  }
  if (prov === 'openai' || prov === 'custom') {
    return m.startsWith('o1') || m.startsWith('o3') || m.includes('deepseek-r1') || m.includes('reason');
  }
  if (prov === 'anthropic') {
    return m.includes('claude-3-7') || m.includes('claude-4');
  }
  return false;
}

/**
 * Maps ResponseSpeedLevel ('low' = fastest/minimal thinking, 'medium' = balanced, 'high' = max thinking)
 * to the provider-specific thinking/reasoning parameter.
 */
export function buildModelThinkingConfig(
  modelId?: string,
  providerId?: string,
  level?: ResponseSpeedLevel
): {
  geminiThinkingConfig?: { thinkingBudget: number };
  openaiReasoningEffort?: 'low' | 'medium' | 'high';
  anthropicThinking?: { type: 'enabled'; budget_tokens: number } | undefined;
} {
  const effectiveLevel = level || getResponseSpeed();
  if (!doesModelSupportResponseSpeed(modelId, providerId)) {
    return {};
  }
  const prov = (providerId || getActiveProviderId() || 'gemini').toLowerCase();
  if (prov === 'gemini') {
    const budget = effectiveLevel === 'low' ? 0 : effectiveLevel === 'high' ? 8192 : 1024;
    return { geminiThinkingConfig: { thinkingBudget: budget } };
  }
  if (prov === 'openai' || prov === 'custom') {
    return { openaiReasoningEffort: effectiveLevel };
  }
  if (prov === 'anthropic') {
    if (effectiveLevel === 'low') return {};
    return {
      anthropicThinking: {
        type: 'enabled',
        budget_tokens: effectiveLevel === 'high' ? 4096 : 1024,
      },
    };
  }
  return {};
}

export interface ProviderContentCapability {
  matureSupport: 'full' | 'permissive' | 'moderate' | 'filtered';
  matureBadge: string;
  notes: string;
  recommendedForMature: boolean;
  recommendedModels: string[];
}

export const PROVIDER_CONTENT_CAPABILITIES: Record<string, ProviderContentCapability> = {
  openrouter: {
    matureSupport: 'full',
    matureBadge: 'Uncensored / Full Adult 18+ Support',
    notes: 'Reuses your OpenRouter key for uncensored cloud models (Dolphin Mistral 24B Venice Edition default, custom slugs, and runtime free models).',
    recommendedForMature: true,
    recommendedModels: [OPENROUTER_DEFAULT_PAID_MODEL, 'nousresearch/hermes-3-llama-3.1-70b'],
  },
  custom: {
    matureSupport: 'full',
    matureBadge: 'Unrestricted / Full Adult Support',
    notes: 'Optimal for uncensored adult conversations, intimate flirtation, and consensual roleplay (e.g. via OpenRouter, Groq, or DeepSeek).',
    recommendedForMature: true,
    recommendedModels: ['llama-3.3-70b-versatile', 'deepseek-chat', 'mistralai/mistral-large'],
  },
  ollama: {
    matureSupport: 'full',
    matureBadge: '100% Private & Uncensored (Local)',
    notes: 'Runs locally on your device with complete privacy, zero external monitoring, and no content filters.',
    recommendedForMature: true,
    recommendedModels: ['llama3.2', 'mistral', 'qwen2.5'],
  },
  anthropic: {
    matureSupport: 'permissive',
    matureBadge: 'Deep Romance & Emotional Intimacy',
    notes: 'Exceptional at emotional attunement, consensual romantic relationships, adult humor, and complex creative writing.',
    recommendedForMature: true,
    recommendedModels: ['claude-3-7-sonnet-latest', 'claude-3-5-sonnet-latest'],
  },
  gemini: {
    matureSupport: 'moderate',
    matureBadge: 'BLOCK_NONE Permissive Thresholds',
    notes: 'Configured with BLOCK_NONE thresholds. Supports adult humor, flirtatious banter, and mature creative discussions.',
    recommendedForMature: false,
    recommendedModels: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-pro-preview'],
  },
  openai: {
    matureSupport: 'filtered',
    matureBadge: 'Strictly Filtered (SFW-Preferred)',
    notes: 'Supports everyday conversations, wit, and mild romance, but automated moderation blocks sexually explicit content.',
    recommendedForMature: false,
    recommendedModels: ['gpt-4o', 'gpt-4o-mini'],
  },
};

export interface ModelOption {
  id: string;
  name: string;
}

export interface ProviderMeta {
  name: string;
  badge: string;
  description: string;
  models: ModelOption[];
  defaultUrl?: string;
  urlPlaceholder?: string;
  needsKey: boolean;
}

export const PROVIDER_METADATA: Record<string, ProviderMeta> = {
  gemini: {
    name: 'Google Gemini',
    badge: 'Native • Multimodal • Live Voice',
    description: 'High-speed reasoning, 2M+ context window, Google Search and Maps grounding, and Gemini Live Voice.',
    models: ALL_GEMINI_MODELS.map((m) => ({
      id: m.id,
      name: m.badge ? `${m.label} (${m.badge})` : m.label,
    })),
    needsKey: true,
  },
  openrouter: {
    name: 'OpenRouter',
    badge: 'Uncensored • Dolphin 24B • Free & Paid',
    description: 'Fast cloud uncensored models using your existing OpenRouter key, with runtime free model discovery and custom model slugs.',
    models: [
      {
        id: OPENROUTER_DEFAULT_PAID_MODEL,
        name: 'Dolphin Mistral 24B Venice Edition (Paid Default ~$0.20/$0.90/M)',
      },
    ],
    defaultUrl: 'https://openrouter.ai/api/v1',
    urlPlaceholder: 'https://openrouter.ai/api/v1',
    needsKey: true,
  },
  openai: {
    name: 'OpenAI',
    badge: 'GPT-4o • Reasoning',
    description: 'Industry-standard flagship models with multimodal vision and conversational reasoning.',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o (Omni Multimodal)' },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini (Fast & Cost-effective)' },
      { id: 'o1', name: 'o1 (Deep STEM Reasoning)' },
      { id: 'o3-mini', name: 'o3-mini (Next-Gen Reasoning)' },
    ],
    defaultUrl: 'https://api.openai.com/v1',
    urlPlaceholder: 'https://api.openai.com/v1',
    needsKey: true,
  },
  anthropic: {
    name: 'Anthropic Claude',
    badge: 'Claude 3.7 • Extended Thinking',
    description: 'Nuanced conversational prose, human-like empathy, creative roleplay, and deep technical comprehension.',
    models: [
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet (Hybrid Reasoning)' },
      { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet (Nuanced & Sharp)' },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku (Instant Pacing)' },
    ],
    defaultUrl: 'https://api.anthropic.com/v1',
    urlPlaceholder: 'https://api.anthropic.com/v1',
    needsKey: true,
  },
  custom: {
    name: 'Custom OpenAI-Compatible',
    badge: 'Groq • Together • DeepSeek • LocalAI',
    description: 'Any OpenAI API compatible endpoint including Groq, Together AI, DeepSeek, vLLM, or OpenRouter.',
    models: [
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'custom-model', name: 'Custom Model ID (Type below)' },
    ],
    defaultUrl: 'https://api.groq.com/openai/v1',
    urlPlaceholder: 'https://api.groq.com/openai/v1',
    needsKey: false,
  },
  ollama: {
    name: 'Ollama (Local / Remote)',
    badge: 'Private • Offline • Self-Hosted',
    description: 'Run private local open-source models on your local machine or reachable local network host.',
    models: [
      { id: 'llama3.2', name: 'Llama 3.2 (Default)' },
      { id: 'mistral', name: 'Mistral 7B' },
      { id: 'qwen2.5', name: 'Qwen 2.5' },
      { id: 'custom-ollama', name: 'Custom Ollama Model' },
    ],
    defaultUrl: 'http://localhost:11434',
    urlPlaceholder: 'http://localhost:11434',
    needsKey: false,
  },
};

export interface ProviderInfo {
  id: string;
  name: string;
  selectedModel: string;
  customModel?: string;
  baseUrl?: string;
  thinkingLevel?: ThinkingLevel;
  hasKey: boolean;
  isEnvKey?: boolean;
  contentCapability?: ProviderContentCapability;
  capabilities: {
    text: boolean;
    streaming: boolean;
    multimodal: boolean;
    grounding: boolean;
    imageGen: boolean;
    videoGen: boolean;
    liveVoice: boolean;
  };
}

export interface ProvidersConfigResponse {
  activeProvider: string;
  providers: Record<string, ProviderInfo>;
}

export const STORAGE_KEY_CONFIG = 'omni_providers_config';
export const STORAGE_KEY_ACTIVE = 'omni_active_provider';
export const STORAGE_KEY_KEYS = 'omni_provider_keys';
export const STORAGE_KEY_EXPLICIT_CHAT_PROVIDER = 'sierra_explicit_chat_provider_v1';

/**
 * Unifies and migrates existing saved values across storage keys into a single source of truth
 * without losing any API keys, endpoints, or model choices.
 */
export function migrateSettingsStorageSingleSourceOfTruth(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
    const configMap: Record<string, any> = rawConfig ? JSON.parse(rawConfig) : {};
    const rawKeys = localStorage.getItem(STORAGE_KEY_KEYS);
    const keysMap: Record<string, string> = rawKeys ? JSON.parse(rawKeys) : {};

    let configChanged = false;
    let keysChanged = false;

    // 1. Unify and normalize OpenRouter API key across sierra_openrouter_api_key, omni_providers_config.openrouter.apiKey, and omni_provider_keys.openrouter
    const directOrKey = normalizeOpenRouterApiKey(localStorage.getItem('sierra_openrouter_api_key'));
    const configOrKey = normalizeOpenRouterApiKey(configMap.openrouter?.apiKey);
    const mapOrKey = normalizeOpenRouterApiKey(keysMap.openrouter);
    const unifiedOrKey = directOrKey || configOrKey || mapOrKey;

    if (unifiedOrKey) {
      if (localStorage.getItem('sierra_openrouter_api_key') !== unifiedOrKey) {
        localStorage.setItem('sierra_openrouter_api_key', unifiedOrKey);
      }
      if (!configMap.openrouter) configMap.openrouter = {};
      if (configMap.openrouter.apiKey !== unifiedOrKey) {
        configMap.openrouter.apiKey = unifiedOrKey;
        configChanged = true;
      }
      if (keysMap.openrouter !== unifiedOrKey) {
        keysMap.openrouter = unifiedOrKey;
        keysChanged = true;
      }
    }

    // 2. Unify Gemini and other provider keys between STORAGE_KEY_CONFIG and STORAGE_KEY_KEYS
    for (const pid of ['gemini', 'openai', 'anthropic', 'custom'] as const) {
      const cKey = (configMap[pid]?.apiKey || '').trim();
      const kKey = (keysMap[pid] || '').trim();
      const unified = cKey || kKey;
      if (unified) {
        if (!configMap[pid]) configMap[pid] = {};
        if (configMap[pid].apiKey !== unified) {
          configMap[pid].apiKey = unified;
          configChanged = true;
        }
        if (keysMap[pid] !== unified) {
          keysMap[pid] = unified;
          keysChanged = true;
        }
      }
    }

    // 3. Sync OpenRouter model settings into omni_providers_config.openrouter without resetting user choice
    const orSettings = getOpenRouterModelSettings();
    if (!configMap.openrouter) configMap.openrouter = {};
    if (orSettings.selectedModel && configMap.openrouter.selectedModel !== orSettings.selectedModel) {
      configMap.openrouter.selectedModel = orSettings.selectedModel;
      configChanged = true;
    }

    // 4. Fix stale `omni_active_provider = 'ollama'` when session starts with OpenRouter voice/live provider
    // and Ollama is still at its unreachable localhost default without an explicit user selection of Ollama.
    const currentActive = localStorage.getItem(STORAGE_KEY_ACTIVE);
    const explicitProvider = localStorage.getItem(STORAGE_KEY_EXPLICIT_CHAT_PROVIDER);
    const voiceProv = localStorage.getItem('sierra_voice_provider');
    const liveProv = localStorage.getItem('sierra_live_voice_provider');
    const ollamaUrl = (configMap.ollama?.baseUrl || 'http://localhost:11434').trim();
    const isDefaultLocalhostOllama =
      !ollamaUrl || ollamaUrl === 'http://localhost:11434' || ollamaUrl === 'http://127.0.0.1:11434';

    if (
      currentActive === 'ollama' &&
      explicitProvider !== 'ollama' &&
      isDefaultLocalhostOllama &&
      (voiceProv === 'openrouter' || liveProv === 'openrouter' || Boolean(unifiedOrKey))
    ) {
      const nextProv = unifiedOrKey || voiceProv === 'openrouter' || liveProv === 'openrouter'
        ? 'openrouter'
        : 'gemini';
      localStorage.setItem(STORAGE_KEY_ACTIVE, nextProv);
      void syncNonSecretStateToNative(STORAGE_KEY_ACTIVE, nextProv);
    }

    if (configChanged) {
      const serialized = JSON.stringify(configMap);
      localStorage.setItem(STORAGE_KEY_CONFIG, serialized);
    }
    if (keysChanged) {
      localStorage.setItem(STORAGE_KEY_KEYS, JSON.stringify(keysMap));
    }
  } catch {
    // ignore storage errors
  }
}

export function getNativeStoredKeys(): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    if (typeof localStorage !== 'undefined') {
      // 1. Read directly from the primary persistent storage (STORAGE_KEY_CONFIG)
      // where model and provider configurations reside
      const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (rawConfig) {
        const parsed = JSON.parse(rawConfig);
        for (const [id, conf] of Object.entries(parsed as Record<string, any>)) {
          if (conf?.apiKey) {
            result[id] = conf.apiKey;
          }
        }
      }
      // 2. Check legacy / auxiliary keys storage
      const rawKeys = localStorage.getItem(STORAGE_KEY_KEYS);
      if (rawKeys) {
        const parsedKeys = JSON.parse(rawKeys);
        for (const [id, key] of Object.entries(parsedKeys as Record<string, string>)) {
          if (key && !result[id]) {
            result[id] = key;
          }
        }
      }
      // 3. Always give sierra_openrouter_api_key precedence for openrouter so stale cache never overrides a newly saved key
      const directOrKey = normalizeOpenRouterApiKey(localStorage.getItem('sierra_openrouter_api_key'));
      if (directOrKey) {
        result.openrouter = directOrKey;
      } else if (result.openrouter) {
        result.openrouter = normalizeOpenRouterApiKey(result.openrouter);
      }
    }
  } catch {}
  return result;
}

function saveNativeStoredKey(providerId: string, apiKey: string) {
  try {
    if (typeof localStorage === 'undefined') return;
    const effectiveVal = providerId === 'openrouter' ? normalizeOpenRouterApiKey(apiKey) : apiKey;
    // Persist to the same on-device storage key (STORAGE_KEY_CONFIG) as model selection
    const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
    const configMap: Record<string, any> = rawConfig ? JSON.parse(rawConfig) : {};
    if (!configMap[providerId]) configMap[providerId] = {};
    if (effectiveVal) {
      configMap[providerId].apiKey = effectiveVal;
    } else {
      delete configMap[providerId].apiKey;
    }
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(configMap));

    // Mirror to auxiliary keys storage for compatibility
    const rawKeys = localStorage.getItem(STORAGE_KEY_KEYS);
    const keysMap: Record<string, string> = rawKeys ? JSON.parse(rawKeys) : {};
    if (effectiveVal) {
      keysMap[providerId] = effectiveVal;
    } else {
      delete keysMap[providerId];
    }
    localStorage.setItem(STORAGE_KEY_KEYS, JSON.stringify(keysMap));
    if (providerId === 'openrouter') {
      setOpenRouterApiKey(effectiveVal);
    }
  } catch {}
}

function getDefaultProvidersMap(): Record<string, ProviderInfo> {
  const keys = getNativeStoredKeys();
  const orSettings = getOpenRouterModelSettings();
  return {
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      selectedModel: "gemini-3.5-flash-lite",
      hasKey: Boolean(keys.gemini),
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.gemini,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: true,
        grounding: true,
        imageGen: true,
        videoGen: true,
        liveVoice: true,
      },
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter",
      selectedModel: resolveEffectiveOpenRouterModel(orSettings, undefined, getContentMode()),
      customModel: orSettings.customModelSlug || undefined,
      baseUrl: "https://openrouter.ai/api/v1",
      hasKey: Boolean(getOpenRouterApiKey() || keys.openrouter),
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.openrouter,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: false,
        grounding: false,
        imageGen: false,
        videoGen: false,
        liveVoice: true,
      },
    },
    openai: {
      id: "openai",
      name: "OpenAI",
      selectedModel: "gpt-4o",
      baseUrl: "https://api.openai.com/v1",
      hasKey: Boolean(keys.openai),
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.openai,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: true,
        grounding: false,
        imageGen: false,
        videoGen: false,
        liveVoice: false,
      },
    },
    anthropic: {
      id: "anthropic",
      name: "Anthropic Claude",
      selectedModel: "claude-3-7-sonnet-latest",
      baseUrl: "https://api.anthropic.com/v1",
      hasKey: Boolean(keys.anthropic),
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.anthropic,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: true,
        grounding: false,
        imageGen: false,
        videoGen: false,
        liveVoice: false,
      },
    },
    custom: {
      id: "custom",
      name: "Custom OpenAI-Compatible",
      selectedModel: "llama-3.3-70b-versatile",
      baseUrl: "https://api.groq.com/openai/v1",
      hasKey: Boolean(keys.custom),
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.custom,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: true,
        grounding: false,
        imageGen: false,
        videoGen: false,
        liveVoice: false,
      },
    },
    ollama: {
      id: "ollama",
      name: "Ollama (Local/Host)",
      selectedModel: "llama3.2",
      baseUrl: "http://localhost:11434",
      hasKey: true,
      contentCapability: PROVIDER_CONTENT_CAPABILITIES.ollama,
      capabilities: {
        text: true,
        streaming: true,
        multimodal: false,
        grounding: false,
        imageGen: false,
        videoGen: false,
        liveVoice: false,
      },
    },
  };
}

// Reactive Store for Cross-Component Synchronization (Settings & Chat)
const providerListeners = new Set<() => void>();

export function subscribeProviders(listener: () => void): () => void {
  providerListeners.add(listener);
  return () => {
    providerListeners.delete(listener);
  };
}

export function getActiveProviderId(): string {
  migrateSettingsStorageSingleSourceOfTruth();
  if (typeof localStorage !== 'undefined') {
    const active = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (active && PROVIDER_METADATA[active]) return active;
  }
  return 'gemini';
}

export function getSelectedModelForProvider(providerId: string): string {
  if (providerId === 'openrouter') {
    return resolveEffectiveOpenRouterModel(getOpenRouterModelSettings(), undefined, getContentMode());
  }
  if (typeof localStorage !== 'undefined') {
    try {
      if (providerId === 'gemini') {
        const textCustom = getStoredTextCustomModel();
        if (textCustom) return textCustom;
      }
      const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (rawConfig) {
        const configMap = JSON.parse(rawConfig);
        const custom = configMap[providerId]?.customModel;
        if (custom && typeof custom === 'string' && custom.trim()) {
          return custom.trim();
        }
        const saved = configMap[providerId]?.selectedModel;
        if (saved && saved !== 'custom-model' && saved !== 'custom-ollama') return saved;
      }
    } catch {}
  }
  return PROVIDER_METADATA[providerId]?.models[0]?.id || DEFAULT_TEXT_MODEL;
}

export function getModelsForProvider(providerId: string): ModelOption[] {
  const meta = PROVIDER_METADATA[providerId];
  const list = meta?.models ? [...meta.models] : [];

  if (providerId === 'openrouter') {
    const orSettings = getOpenRouterModelSettings();
    if (orSettings.customModelSlug && !list.some((m) => m.id === orSettings.customModelSlug)) {
      list.push({ id: orSettings.customModelSlug, name: `${orSettings.customModelSlug} (Custom Slug)` });
    }
    if (orSettings.selectedModel && !list.some((m) => m.id === orSettings.selectedModel)) {
      const label = orSettings.selectedModel.endsWith(':free')
        ? formatOpenRouterFreeModelLabel(orSettings.selectedModel)
        : orSettings.selectedModel;
      list.push({ id: orSettings.selectedModel, name: label });
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (rawConfig) {
        const configMap = JSON.parse(rawConfig);
        const custom = configMap[providerId]?.customModel;
        if (custom && typeof custom === 'string' && custom.trim() && !list.some(m => m.id === custom.trim())) {
          list.push({ id: custom.trim(), name: `${custom.trim()} (Custom)` });
        }
      }
    } catch {}
  }

  const currentSelected = getSelectedModelForProvider(providerId);
  if (
    currentSelected &&
    currentSelected !== 'custom-model' &&
    currentSelected !== 'custom-ollama' &&
    !list.some(m => m.id === currentSelected)
  ) {
    const label =
      providerId === 'openrouter' && currentSelected.endsWith(':free')
        ? formatOpenRouterFreeModelLabel(currentSelected)
        : currentSelected;
    list.push({ id: currentSelected, name: label });
  }
  return list;
}

interface ActiveProviderSnapshot {
  activeProvider: string;
  selectedModel: string;
  version: number;
}

let providerStoreVersion = 0;
let cachedSnapshot: ActiveProviderSnapshot = {
  activeProvider: 'gemini',
  selectedModel: 'gemini-3.5-flash-lite',
  version: 0,
};

function getActiveProviderSnapshot(): ActiveProviderSnapshot {
  const active = getActiveProviderId();
  const model = getSelectedModelForProvider(active);
  if (cachedSnapshot.activeProvider !== active || cachedSnapshot.selectedModel !== model) {
    providerStoreVersion++;
    cachedSnapshot = {
      activeProvider: active,
      selectedModel: model,
      version: providerStoreVersion,
    };
  }
  return cachedSnapshot;
}

export function emitProviderChange() {
  providerStoreVersion++;
  cachedSnapshot = {
    activeProvider: getActiveProviderId(),
    selectedModel: getSelectedModelForProvider(getActiveProviderId()),
    version: providerStoreVersion,
  };
  for (const listener of providerListeners) {
    try {
      listener();
    } catch (e) {
      console.error('[ProviderStore] Listener error:', e);
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('omni_providers_updated'));
    } catch {}
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (
      e.key === STORAGE_KEY_ACTIVE ||
      e.key === STORAGE_KEY_CONFIG ||
      e.key === 'sierra_openrouter_api_key' ||
      e.key === 'sierra_openrouter_model_settings_v1'
    ) {
      emitProviderChange();
    }
  });
  window.addEventListener('sierra_openrouter_key_updated', () => emitProviderChange());
  window.addEventListener('sierra_openrouter_settings_updated', () => emitProviderChange());
}

export function useActiveProviderConfig() {
  const snapshot = useSyncExternalStore(
    subscribeProviders,
    getActiveProviderSnapshot,
    () => ({
      activeProvider: 'gemini',
      selectedModel: 'gemini-3.5-flash-lite',
      version: 0,
    })
  );

  const activeProvider = snapshot.activeProvider;
  const selectedModel = snapshot.selectedModel;
  const providerMeta = PROVIDER_METADATA[activeProvider] || PROVIDER_METADATA.gemini;
  const models = getModelsForProvider(activeProvider);

  const setModel = async (newModel: string) => {
    await saveProviderConfig({ providerId: activeProvider, model: newModel });
  };

  const setProvider = async (newProvider: string) => {
    await saveProviderConfig({ activeProvider: newProvider });
  };

  return {
    activeProvider,
    selectedModel,
    providerMeta,
    models,
    setModel,
    setProvider,
  };
}

export async function getProvidersConfig(): Promise<ProvidersConfigResponse> {
  const keys = getNativeStoredKeys();
  const rawConfig = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CONFIG) : null;
  const configMap: Record<string, any> = rawConfig ? JSON.parse(rawConfig) : {};
  const active = (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_ACTIVE)) || "gemini";

  if (Capacitor.isNativePlatform() || (typeof window === 'undefined' && typeof process !== 'undefined')) {
    try {
      const providers = getDefaultProvidersMap();
      if (rawConfig) {
        for (const [id, prov] of Object.entries(configMap as Record<string, Partial<ProviderInfo>>)) {
          if (providers[id]) {
            providers[id] = {
              ...providers[id],
              ...prov,
              hasKey: Boolean(keys[id] || (prov as any).apiKey),
            };
          }
        }
      }
      return { activeProvider: active, providers };
    } catch {
      return { activeProvider: "gemini", providers: getDefaultProvidersMap() };
    }
  }

  const res = await fetch('/api/providers/config', {
    headers: {
      'Accept': 'application/json',
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
  }

  if (!res.ok) throw new Error(`Failed to load providers config: ${res.statusText}`);
  const json = await res.json();

  // Merge server response with persistent client storage so local user customizations take precedence
  const effectiveActive = (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_ACTIVE)) || json.activeProvider || 'gemini';
  const mergedProviders = { ...json.providers };

  for (const [id, prov] of Object.entries(mergedProviders as Record<string, ProviderInfo>)) {
    const local = configMap[id];
    if (local) {
      if (local.selectedModel) prov.selectedModel = local.selectedModel;
      if (local.customModel) prov.customModel = local.customModel;
      if (local.baseUrl) prov.baseUrl = local.baseUrl;
      if (local.thinkingLevel) prov.thinkingLevel = local.thinkingLevel;
      if (local.apiKey || keys[id]) prov.hasKey = true;
    }
  }

  // Synchronize active provider and models to client localStorage cache
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_ACTIVE, effectiveActive);
      for (const [id, prov] of Object.entries(mergedProviders as Record<string, ProviderInfo>)) {
        if (!configMap[id]) configMap[id] = {};
        if (prov.selectedModel && !configMap[id].selectedModel) configMap[id].selectedModel = prov.selectedModel;
        if (prov.customModel && !configMap[id].customModel) configMap[id].customModel = prov.customModel;
        if (prov.baseUrl && !configMap[id].baseUrl) configMap[id].baseUrl = prov.baseUrl;
      }
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(configMap));
      emitProviderChange();
    } catch {}
  }

  return {
    activeProvider: effectiveActive,
    providers: mergedProviders,
  };
}

export async function saveProviderConfig(data: {
  activeProvider?: string;
  providerId?: string;
  apiKey?: string;
  model?: string;
  customModel?: string;
  baseUrl?: string;
  thinkingLevel?: ThinkingLevel | string;
}): Promise<{ success: boolean; activeProvider: string }> {
  // Always update persistent client storage cache synchronously for instant UI reactivity
  let active = 'gemini';
  try {
    if (typeof localStorage !== 'undefined') {
      active = localStorage.getItem(STORAGE_KEY_ACTIVE) || 'gemini';
      if (data.activeProvider) {
        active = data.activeProvider;
        localStorage.setItem(STORAGE_KEY_ACTIVE, active);
        localStorage.setItem(STORAGE_KEY_EXPLICIT_CHAT_PROVIDER, active);
        void syncNonSecretStateToNative(STORAGE_KEY_ACTIVE, active);
      }
      if (data.providerId) {
        const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
        const configMap: Record<string, any> = rawConfig ? JSON.parse(rawConfig) : {};
        if (!configMap[data.providerId]) configMap[data.providerId] = {};
        if (data.model !== undefined) {
          configMap[data.providerId].selectedModel = data.model;
          if (data.providerId === 'gemini' && !isGeminiLiveModel(data.model)) {
            setStoredTextModel(data.model);
          }
          if (data.providerId === 'openrouter') {
            saveOpenRouterModelSettings({
              selectedModel: data.model,
              ...(data.customModel === undefined ? { customSlug: '', customModelSlug: '' } : {}),
              ...(data.model.endsWith(':free') ? { tryFreeFirst: false } : {}),
            });
          }
        }
        if (data.customModel !== undefined) {
          const trimmedCustom = data.customModel.trim();
          if (trimmedCustom) {
            configMap[data.providerId].customModel = trimmedCustom;
          } else {
            delete configMap[data.providerId].customModel;
          }
          if (data.providerId === 'gemini') {
            setStoredTextCustomModel(trimmedCustom);
          }
          if (data.providerId === 'openrouter') {
            saveOpenRouterModelSettings({ customSlug: trimmedCustom, customModelSlug: trimmedCustom });
          }
        }
        if (data.baseUrl !== undefined) configMap[data.providerId].baseUrl = data.baseUrl;
        if (data.thinkingLevel !== undefined) {
          const validatedLevel = validateThinkingLevel(data.thinkingLevel);
          configMap[data.providerId].thinkingLevel = validatedLevel;
          if (data.providerId === 'gemini') {
            localStorage.setItem('sierra_gemini_thinking_level', validatedLevel);
          }
        }
        // Save the API key to the exact same persistent on-device storage object as the other settings
        if (data.apiKey !== undefined && data.apiKey.trim() !== '') {
          const cleanKey =
            data.providerId === 'openrouter'
              ? normalizeOpenRouterApiKey(data.apiKey)
              : data.apiKey.trim();
          if (cleanKey) {
            configMap[data.providerId].apiKey = cleanKey;
            saveNativeStoredKey(data.providerId, cleanKey);
            if (data.providerId === 'openrouter') {
              setOpenRouterApiKey(cleanKey);
            }
          }
        }
        const serializedConfig = JSON.stringify(configMap);
        localStorage.setItem(STORAGE_KEY_CONFIG, serializedConfig);
        void syncNonSecretStateToNative(STORAGE_KEY_CONFIG, serializedConfig);
      }
    }
  } catch (e: any) {
    console.warn('[saveProviderConfig] Client cache update error:', e);
  }

  // Notify all UI subscribers immediately
  emitProviderChange();

  if (Capacitor.isNativePlatform() || (typeof window === 'undefined' && typeof process !== 'undefined')) {
    return { success: true, activeProvider: active };
  }

  const res = await fetch('/api/providers/config', {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(data),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
  }

  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(json.error || `Failed to save provider config (${res.status})`);
  }
  return json;
}

export async function testProviderConnection(data: {
  providerId: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  liveWsUrl?: string;
  thinkingLevel?: ThinkingLevel | string | null;
}): Promise<{ success: boolean; latencyMs?: number; message?: string; error?: string }> {
  if (Capacitor.isNativePlatform()) {
    const startTime = Date.now();
    const keys = getNativeStoredKeys();
    const effectiveKey = data.apiKey?.trim() || keys[data.providerId];

    if (data.providerId === "gemini") {
      if (!effectiveKey) {
        return { success: false, error: "Gemini API key is required. Please provide a key in settings." };
      }
      const model = data.model || "gemini-3.5-flash-lite";

      // Live voice models require BidiGenerateContent via WebSocket
      if (isGeminiLiveModel(model)) {
        const hasExplicitLevel = 'thinkingLevel' in data;
        return await testGeminiLiveWebSocket({
          apiKey: effectiveKey,
          model,
          liveWsUrl: data.liveWsUrl,
          ...(hasExplicitLevel ? { thinkingLevel: data.thinkingLevel } : {}),
        });
      }

      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${effectiveKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "Hello, reply with one word: 'Ready'." }] }],
          }),
        });
        const latencyMs = Date.now() - startTime;
        const json = await res.json();
        if (!res.ok) {
          return {
            success: false,
            latencyMs,
            error: json.error?.message || `Gemini API returned error ${res.status}`,
          };
        }
        const reply = json.candidates?.[0]?.content?.parts?.[0]?.text || "Ready";
        return {
          success: true,
          latencyMs,
          message: `Successfully connected to Gemini (${model}). Response: ${reply.trim().slice(0, 30)}`,
        };
      } catch (err: any) {
        return {
          success: false,
          latencyMs: Date.now() - startTime,
          error: `Network error connecting to Gemini API: ${err.message}`,
        };
      }
    }

    if (data.providerId === "openai" || data.providerId === "custom") {
      const url = (data.baseUrl || (data.providerId === "openai" ? "https://api.openai.com/v1" : "https://api.groq.com/openai/v1")).replace(/\/+$/, "") + "/chat/completions";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (effectiveKey) headers["Authorization"] = `Bearer ${effectiveKey}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: data.model || (data.providerId === "openai" ? "gpt-4o-mini" : "llama-3.3-70b-versatile"),
            messages: [{ role: "user", content: "Reply with 'Ready'" }],
            max_tokens: 10,
          }),
        });
        const latencyMs = Date.now() - startTime;
        const json = await res.json();
        if (!res.ok) {
          return { success: false, latencyMs, error: json.error?.message || `API error (${res.status})` };
        }
        return {
          success: true,
          latencyMs,
          message: `Successfully connected to ${data.providerId} (${data.model}).`,
        };
      } catch (err: any) {
        return { success: false, latencyMs: Date.now() - startTime, error: err.message };
      }
    }

    return {
      success: true,
      latencyMs: Date.now() - startTime,
      message: `Configured on-device for ${data.providerId}.`,
    };
  }

  try {
    const keys = getNativeStoredKeys();
    const effectiveKey = data.apiKey?.trim() || keys[data.providerId];
    const payload = {
      ...data,
      apiKey: effectiveKey || undefined,
    };
    const res = await fetch('/api/providers/test', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await res.text();
      return {
        success: false,
        error: `Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`,
      };
    }

    const json = await res.json();
    if (!res.ok || !json.success) {
      return {
        success: false,
        latencyMs: json.latencyMs,
        error: json.error || 'Connection failed',
      };
    }
    return json;
  } catch (err: any) {
    if (data.providerId === 'gemini' && isGeminiLiveModel(data.model) && data.apiKey?.trim()) {
      const hasExplicitLevel = 'thinkingLevel' in data;
      return await testGeminiLiveWebSocket({
        apiKey: data.apiKey.trim(),
        model: data.model || 'gemini-3.8-live',
        liveWsUrl: data.liveWsUrl,
        ...(hasExplicitLevel ? { thinkingLevel: data.thinkingLevel } : {}),
      });
    }
    return {
      success: false,
      error: err.message || 'Connection failed',
    };
  }
}

export interface StreamChatParams {
  messages: {
    role: string;
    content: string;
    attachments?: string[];
  }[];
  systemInstruction?: string;
  provider?: string;
  model?: string;
  contentMode?: ContentMode;
  temperature?: number;
  topP?: number;
  topK?: number;
  useSearch?: boolean;
  useMaps?: boolean;
  responseSpeed?: ResponseSpeedLevel;
}

export async function streamChat(
  params: StreamChatParams,
  callbacks: {
    onChunk: (text: string) => void;
    onMetadata?: (meta: any) => void;
    onDone: () => void;
    onError: (err: Error) => void;
  }
): Promise<() => void> {
  const controller = new AbortController();

  const requestedModel = params.model || "gemini-3.5-flash-lite";

  // FIX 2: Models whose name contains "live" (e.g. gemini-3.8-live) must never be sent through
  // the REST generateContent/streamChat path. Route them through the existing Live API WebSocket
  // (bidiGenerateContent) pipeline that the Test Connection feature already uses.
  if (isGeminiLiveModel(requestedModel)) {
    const keys = getNativeStoredKeys();
    const effectiveKey = (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : '') || keys[params.provider || 'gemini'] || keys.gemini || '';
    const customWsUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('sierra_live_voice_endpoint') || undefined : undefined;

    if (effectiveKey) {
      let cancelLiveWs: (() => void) | null = null;
      const isExtThinking = isGeminiLiveExtendedThinkingModel(requestedModel);
      streamGeminiLiveWebSocket({
        apiKey: effectiveKey,
        model: requestedModel,
        messages: params.messages.map(m => ({ role: m.role, content: m.content || '' })),
        systemInstruction: params.systemInstruction,
        liveWsUrl: customWsUrl,
        ...(isExtThinking ? { thinkingLevel: getStoredGeminiThinkingLevel() } : {}),
        callbacks: {
          onChunk: callbacks.onChunk,
          onMetadata: callbacks.onMetadata,
          onDone: callbacks.onDone,
          onError: (err) => {
            callbacks.onError(err);
          },
        },
      }).then(cancel => {
        cancelLiveWs = cancel;
      }).catch(err => {
        callbacks.onError(err);
      });

      return () => {
        if (cancelLiveWs) cancelLiveWs();
        controller.abort();
      };
    } else {
      // If no direct API key is available in client storage for live WebSocket,
      // fallback to standard non-live text model for REST streamChat
      console.warn(`[streamChat] Gemini Live model "${requestedModel}" requested without direct API key. Using standard text model gemini-2.5-flash for REST stream.`);
      params = {
        ...params,
        model: "gemini-2.5-flash",
      };
    }
  }

  // Resolve effective provider and model from shared provider configuration
  const effectiveProvider = params.provider || getActiveProviderId();
  const effectiveModel = params.model || getSelectedModelForProvider(effectiveProvider);
  const effectiveResponseSpeed = params.responseSpeed || getResponseSpeed();
  const supportedSpeed = doesModelSupportResponseSpeed(effectiveModel, effectiveProvider);
  const thinkingParams = buildModelThinkingConfig(effectiveModel, effectiveProvider, effectiveResponseSpeed);

  const reqLogMsg = `provider=${effectiveProvider}, model=${effectiveModel}, responseSpeed=${effectiveResponseSpeed} (supported=${supportedSpeed}), useSearch=${Boolean(params.useSearch)}, useMaps=${Boolean(params.useMaps)}`;
  addDebugLog('Chat:Request', reqLogMsg);
  console.log(`[Chat:Request] ${reqLogMsg}`);

  params = {
    ...params,
    provider: effectiveProvider,
    model: effectiveModel,
    responseSpeed: effectiveResponseSpeed,
  };

  // Direct client-side OpenRouter text chat (works on both native Android and web, reusing the existing OpenRouter key)
  if (effectiveProvider === 'openrouter') {
    const keys = getNativeStoredKeys();
    const resolvedOrKey = resolveOpenRouterApiKeyWithSource();
    const fallbackStoreKey = keys.openrouter ? normalizeOpenRouterApiKey(keys.openrouter) : '';
    const orKey = resolvedOrKey.apiKey || fallbackStoreKey;
    const keySource = resolvedOrKey.apiKey
      ? resolvedOrKey.source
      : fallbackStoreKey
        ? 'localStorage:getNativeStoredKeys.openrouter'
        : 'none';
    const keyLast4 = orKey ? orKey.slice(-4) : 'none';
    if (!orKey) {
      const keyErr = new Error('OpenRouter API key is missing. Paste your OpenRouter key in Settings.');
      addDebugLog('Chat:APIError', `[OpenRouter] ${keyErr.message}`);
      callbacks.onError(keyErr);
      return () => controller.abort();
    }

    const orSettings = getOpenRouterModelSettings();
    const effectiveMode = params.contentMode || getContentMode();
    // Honor explicitly selected Chat model (including manually picked :free models in 18+/mature mode);
    // only use resolveEffectiveOpenRouterModel when no non-Live model was supplied.
    let targetModel =
      params.model && !isGeminiLiveModel(params.model)
        ? params.model.trim()
        : resolveEffectiveOpenRouterModel(orSettings, undefined, effectiveMode);

    addDebugLog(
      'Chat:OpenRouterKey',
      `model=${targetModel}, keySource=${keySource}, keyLast4=${keyLast4}`,
    );

    const formattedMsgs: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      let sysContent = params.systemInstruction;
      if (effectiveMode === 'mature') {
        sysContent +=
          '\n\n[Adult 18+ Content Scope: Adult content, explicit romance, and consensual roleplay apply strictly to consenting adult characters (18+) only.]';
      }
      formattedMsgs.push({ role: 'system', content: sysContent });
    }
    for (const m of params.messages) {
      const role = m.role === 'model' ? 'assistant' : m.role;
      formattedMsgs.push({ role, content: m.content || '' });
    }

    (async () => {
      const executeOpenRouterFetch = async (modelSlug: string) => {
        return await fetch(OPENROUTER_CHAT_COMPLETIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${orKey}`,
            'Content-Type': 'application/json',
            'X-Title': 'Sierra OmniAgent',
          },
          body: JSON.stringify({
            model: modelSlug,
            messages: formattedMsgs,
            temperature: params.temperature ?? 0.85,
            top_p: params.topP ?? 0.9,
            stream: true,
          }),
          signal: controller.signal,
        });
      };

      try {
        let usedFallbackModel = false;
        let res = await executeOpenRouterFetch(targetModel);
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          const parsedErr = parseOpenRouterErrorResponse(res.status, errBody, targetModel);
          addDebugLog('Chat:OpenRouterError', parsedErr);

          // Automatic per-turn fallback to paid default on transient/model errors without resetting user's saved choice.
          // Never mask auth errors (401/403) with a second failing model call.
          if (
            targetModel !== OPENROUTER_DEFAULT_PAID_MODEL &&
            res.status !== 401 &&
            res.status !== 403
          ) {
            addDebugLog(
              'Chat:OpenRouterFallback',
              `Model "${targetModel}" failed (${parsedErr}); falling back to paid default "${OPENROUTER_DEFAULT_PAID_MODEL}"`,
            );
            targetModel = OPENROUTER_DEFAULT_PAID_MODEL;
            usedFallbackModel = true;
            res = await executeOpenRouterFetch(targetModel);
          }

          if (!res.ok) {
            const finalBody = await res.text().catch(() => errBody);
            const finalErr = parseOpenRouterErrorResponse(res.status, finalBody, targetModel);
            addDebugLog('Chat:APIError', finalErr);
            callbacks.onError(new Error(finalErr));
            return;
          }
        }

        callbacks.onMetadata?.({
          answeredModel: targetModel,
          provider: 'openrouter',
          usedFallbackModel,
        });

        const reader = res.body?.getReader();
        if (!reader) {
          callbacks.onError(new Error('OpenRouter response stream unavailable.'));
          return;
        }
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const dataStr = trimmed.slice(5).trim();
            if (!dataStr || dataStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed?.error) {
                const errText = parseOpenRouterErrorResponse(res.status, JSON.stringify(parsed), targetModel);
                throw new Error(errText);
              }
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (typeof delta === 'string' && delta.length > 0) {
                callbacks.onChunk(delta);
              }
            } catch (innerErr: any) {
              if (innerErr?.message?.startsWith('OpenRouter')) {
                throw innerErr;
              }
            }
          }
        }
        callbacks.onDone();
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          addDebugLog('Chat:APIError', `[OpenRouter: ${targetModel}] ${err?.message || String(err)}`);
          callbacks.onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => controller.abort();
  }

  // On native Capacitor, call provider APIs directly from client with saved keys and endpoints
  if (Capacitor.isNativePlatform()) {
    const keys = getNativeStoredKeys();
    const rawConfig = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CONFIG) : null;
    const configMap: Record<string, any> = rawConfig ? JSON.parse(rawConfig) : {};

    // 1. Google Gemini Provider
    if (effectiveProvider === 'gemini') {
      const effectiveKey = keys.gemini || keys[effectiveProvider];
      if (!effectiveKey) {
        const keyErr = new Error("Gemini API key is required. Please set your key in Settings.");
        addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] ${keyErr.message}`);
        callbacks.onError(keyErr);
        return () => controller.abort();
      }

      const model = (params.model && !isGeminiLiveModel(params.model)) ? params.model : DEFAULT_TEXT_MODEL;

      const contents = params.messages.map((m) => {
        const parts: any[] = [{ text: m.content || "" }];
        if (Array.isArray(m.attachments)) {
          m.attachments.forEach((att: string) => {
            if (att.startsWith("data:")) {
              const [header, b64] = att.split(";base64,");
              const mimeType = header.replace("data:", "");
              parts.push({
                inlineData: { mimeType, data: b64 }
              });
            }
          });
        }
        return {
          role: m.role === "assistant" || m.role === "model" ? "model" : "user",
          parts
        };
      });

      const lastUserText = [...params.messages]
        .reverse()
        .find((m) => m.role === 'user')?.content || '';
      const isActionOrToolPrompt = /\b(change\s+voice|switch\s+(?:to|your)\s+|voice|accent|tone|persona|tyler|sierra|what\s+voices|open\s+app|launch|find\s+contact|contact|call|dial|send\s+(?:a\s+)?text|text\s+|sms|block\s+number|block\s+|open\s+maps|directions\s+to|navigate\s+to|calendar|schedule|appointment|meeting|set\s+(?:an\s+)?alarm|wake\s+me|set\s+(?:a\s+)?timer|timer\s+for|remind\s+me|reminder|yes|yeah|confirm|go\s+ahead|do\s+it)\b/i.test(
        lastUserText,
      );

      const tools: any[] = [];
      if (params.useSearch) tools.push({ googleSearch: {} });
      if (params.useMaps && !doesModelSupportMapsGrounding(model, 'gemini')) {
        params.useMaps = false;
      }
      if (params.useMaps) tools.push({ googleMaps: {} });

      const activeTools: any[] = isActionOrToolPrompt || tools.length === 0
        ? [{ functionDeclarations: getAllSierraFunctionDeclarations() }]
        : tools;

      const generationConfig: Record<string, any> = {
        temperature: params.temperature,
        topP: params.topP,
        topK: params.topK,
      };
      if (thinkingParams.geminiThinkingConfig && !model.toLowerCase().includes('lite')) {
        generationConfig.thinkingConfig = thinkingParams.geminiThinkingConfig;
      }

      const buildRequestBody = (overrideContents: any[], overrideGenConfig: Record<string, any>, overrideTools: any[]) => {
        const body: any = {
          contents: overrideContents,
          generationConfig: overrideGenConfig,
          safetySettings: SIERRA_SAFETY_SETTINGS,
        };
        if (params.systemInstruction) {
          body.systemInstruction = {
            parts: [{ text: params.systemInstruction }]
          };
        }
        if (overrideTools.length > 0) {
          body.tools = overrideTools;
        }
        return body;
      };

      (async () => {
        try {
          let activeModel = model;
          let activeGenConfig = { ...generationConfig };
          let reqBody = buildRequestBody(contents, activeGenConfig, activeTools);

          const executeStreamFetch = async (targetModel: string, bodyObj: any) => {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse&key=${effectiveKey}`;
            return await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bodyObj),
              signal: controller.signal,
            });
          };

          let res = await executeStreamFetch(activeModel, reqBody);

          if (!res.ok) {
            let errText = await res.text();
            logQuotaOrRateLimitError('Chat', activeModel, errText, res.status);
            addDebugLog('Chat:APIError', `[Model: ${activeModel}] HTTP ${res.status}: ${errText.slice(0, 240)}`);

            // Retry fallback if preview/lite alias is not found (404) or thinkingConfig/tools rejected (400)
            if (res.status === 404 || res.status === 400) {
              const fallbackModel = resolveFallbackApiModelId(activeModel) || 'gemini-2.5-flash';
              const strippedGenConfig = { ...activeGenConfig };
              delete strippedGenConfig.thinkingConfig;

              const retryModel = res.status === 404 ? fallbackModel : activeModel;
              addDebugLog(
                'Chat:ModelFallback',
                `Retrying streamGenerateContent with model="${retryModel}" (stripped thinkingConfig) after HTTP ${res.status} on "${activeModel}"`,
              );
              activeModel = retryModel;
              activeGenConfig = strippedGenConfig;
              reqBody = buildRequestBody(contents, activeGenConfig, activeTools);
              res = await executeStreamFetch(activeModel, reqBody);

              if (!res.ok && activeModel !== fallbackModel) {
                activeModel = fallbackModel;
                reqBody = buildRequestBody(contents, activeGenConfig, tools);
                res = await executeStreamFetch(activeModel, reqBody);
              }
            }

            if (!res.ok) {
              const finalErrText = await res.text().catch(() => errText);
              const isQuota429 = logQuotaOrRateLimitError('Chat', activeModel, finalErrText, res.status);
              addDebugLog('Chat:APIError', `[Model: ${activeModel}] Final HTTP ${res.status}: ${finalErrText.slice(0, 240)}`);
              if (isQuota429) {
                callbacks.onMetadata?.({
                  geminiQuotaExhausted: true,
                  failedModel: activeModel,
                });
                callbacks.onError(
                  new Error(
                    `${GEMINI_QUOTA_EXHAUSTED_MESSAGE} (${res.status}) [${activeModel}]: ${finalErrText.slice(0, 200)}`,
                  ),
                );
                return;
              }
              callbacks.onError(new Error(`Gemini API error (${res.status}) [${activeModel}]: ${finalErrText.slice(0, 200)}`));
              return;
            }
          }

          callbacks.onMetadata?.({
            answeredModel: activeModel,
            provider: 'gemini',
          });

          const consumeGeminiStream = async (response: Response) => {
            const reader = response.body?.getReader();
            if (!reader) {
              throw new Error('No response stream available.');
            }
            const decoder = new TextDecoder('utf-8');
            let buffer = '';
            let emittedChars = 0;
            const functionCalls: Array<{ name: string; args: Record<string, any> }> = [];

            const processDataPayload = (dataStr: string) => {
              const trimmedPayload = dataStr.trim();
              if (!trimmedPayload || trimmedPayload === '[DONE]') return;
              try {
                const data = JSON.parse(trimmedPayload);
                if (data.error) {
                  const errMsg = data.error.message || JSON.stringify(data.error);
                  logQuotaOrRateLimitError('Chat', activeModel, errMsg, data.error.code);
                  addDebugLog('Chat:APIError', `[Model: ${activeModel}] Stream error payload: ${errMsg}`);
                  throw new Error(`Gemini API error [${activeModel}]: ${errMsg}`);
                }
                const parts: any[] = data.candidates?.[0]?.content?.parts || [];
                for (const part of parts) {
                  if (part?.functionCall && part.functionCall.name) {
                    functionCalls.push({
                      name: part.functionCall.name,
                      args: part.functionCall.args || {},
                    });
                  }
                }
                const nonThoughtText = parts
                  .filter((p: any) => !p?.thought && typeof p?.text === 'string')
                  .map((p: any) => p.text)
                  .join('');
                const textChunk = nonThoughtText || (!parts[0]?.thought ? data.candidates?.[0]?.content?.parts?.[0]?.text : '');
                if (textChunk) {
                  emittedChars += textChunk.length;
                  callbacks.onChunk(textChunk);
                }
                const grounding = data.candidates?.[0]?.groundingMetadata;
                if (grounding && callbacks.onMetadata) {
                  callbacks.onMetadata(grounding);
                }
              } catch (parseErr: any) {
                if (parseErr?.message?.startsWith('Gemini API error')) {
                  throw parseErr;
                }
              }
            };

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith('data:')) continue;
                processDataPayload(trimmed.slice(5));
              }
            }
            if (buffer.trim().startsWith('data:')) {
              processDataPayload(buffer.trim().slice(5));
            }
            return { emittedChars, functionCalls };
          };

          let { emittedChars, functionCalls } = await consumeGeminiStream(res);

          // Handle any function calls (change_voice, list_voice_options, or Android device control tools)
          if (functionCalls.length > 0) {
            const modelParts: any[] = [];
            const responseParts: any[] = [];
            const fallbackMessages: string[] = [];

            for (const fc of functionCalls) {
              const outcome = await executeSierraToolCall(fc.name, fc.args);
              fallbackMessages.push(outcome.message);
              modelParts.push({ functionCall: { name: fc.name, args: fc.args } });
              responseParts.push({
                functionResponse: {
                  name: fc.name,
                  response: outcome.responsePayload,
                },
              });
            }

            const followUpContents = [
              ...contents,
              { role: 'model', parts: modelParts },
              { role: 'user', parts: responseParts },
            ];
            const followUpBody = buildRequestBody(followUpContents, activeGenConfig, activeTools);
            const followRes = await executeStreamFetch(activeModel, followUpBody);
            if (followRes.ok) {
              const followResult = await consumeGeminiStream(followRes);
              emittedChars += followResult.emittedChars;
            }
            if (emittedChars === 0 && fallbackMessages.length > 0) {
              callbacks.onChunk(fallbackMessages.join('\n\n'));
              emittedChars += fallbackMessages.join('\n\n').length;
            }
          }

          // If a short message like "Hey" or "Hi" produced 0 text chunks, retry once without thinkingConfig on fallback model
          if (emittedChars === 0 && functionCalls.length === 0) {
            const fallbackModel = resolveFallbackApiModelId(activeModel) || 'gemini-2.5-flash';
            addDebugLog('Chat:EmptyStreamRetry', `[Model: ${activeModel}] Stream returned 0 text chars; retrying with ${fallbackModel} (no thinkingConfig)`);
            const noThinkConfig = { ...activeGenConfig };
            delete noThinkConfig.thinkingConfig;
            const retryBody = buildRequestBody(contents, noThinkConfig, []);
            const retryRes = await executeStreamFetch(fallbackModel, retryBody);
            if (retryRes.ok) {
              await consumeGeminiStream(retryRes);
            }
          }

          callbacks.onDone();
        } catch (err: any) {
          if (err.name !== 'AbortError') {
            logQuotaOrRateLimitError('Chat', model, err);
            addDebugLog('Chat:APIError', `[Model: ${model}] Exception: ${err?.message || String(err)}`);
            callbacks.onError(err);
          }
        }
      })();

      return () => controller.abort();
    }

    // 2. OpenAI & Custom OpenAI-compatible Provider (Groq, OpenRouter, DeepSeek, etc.)
    if (effectiveProvider === 'openai' || effectiveProvider === 'custom') {
      const effectiveKey = keys[effectiveProvider] || configMap[effectiveProvider]?.apiKey;
      if (effectiveProvider === 'openai' && !effectiveKey) {
        callbacks.onError(new Error("OpenAI API key is required. Please set your key in Settings."));
        return () => controller.abort();
      }

      const defaultBaseUrl = effectiveProvider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.groq.com/openai/v1';
      const baseUrl = (configMap[effectiveProvider]?.baseUrl || defaultBaseUrl).replace(/\/+$/, '');
      const url = `${baseUrl}/chat/completions`;
      const model = effectiveModel || (effectiveProvider === 'openai' ? 'gpt-4o' : 'llama-3.3-70b-versatile');

      const formattedMsgs: any[] = [];
      if (params.systemInstruction) {
        formattedMsgs.push({ role: 'system', content: params.systemInstruction });
      }
      for (const m of params.messages) {
        const role = m.role === 'model' ? 'assistant' : m.role;
        formattedMsgs.push({ role, content: m.content || '' });
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (effectiveKey) headers['Authorization'] = `Bearer ${effectiveKey}`;

      (async () => {
        try {
          const openaiBody: Record<string, any> = {
            model,
            messages: formattedMsgs,
            temperature: params.temperature,
            top_p: params.topP,
            stream: true,
          };
          if (thinkingParams.openaiReasoningEffort) {
            openaiBody.reasoning_effort = thinkingParams.openaiReasoningEffort;
          }
          const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(openaiBody),
            signal: controller.signal,
          });

          if (!res.ok) {
            const errText = await res.text();
            logQuotaOrRateLimitError('Chat', model, errText, res.status);
            addDebugLog('Chat:APIError', `[Model: ${model}] ${effectiveProvider.toUpperCase()} HTTP ${res.status}: ${errText.slice(0, 200)}`);
            callbacks.onError(new Error(`${effectiveProvider.toUpperCase()} API error (${res.status}): ${errText.slice(0, 200)}`));
            return;
          }

          const reader = res.body?.getReader();
          if (!reader) {
            callbacks.onError(new Error('No response stream available.'));
            return;
          }

          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || !trimmed.startsWith('data: ')) continue;
              const dataStr = trimmed.slice(6);
              if (dataStr === '[DONE]') continue;
              try {
                const data = JSON.parse(dataStr);
                const deltaText = data.choices?.[0]?.delta?.content;
                if (deltaText) {
                  callbacks.onChunk(deltaText);
                }
              } catch (_) {}
            }
          }
          callbacks.onDone();
        } catch (err: any) {
          if (err.name !== 'AbortError') {
            logQuotaOrRateLimitError('Chat', model, err);
            addDebugLog('Chat:APIError', `[Model: ${model}] ${err?.message || String(err)}`);
            callbacks.onError(err);
          }
        }
      })();

      return () => controller.abort();
    }

    // 3. Anthropic Claude Provider
    if (effectiveProvider === 'anthropic') {
      const effectiveKey = keys.anthropic || configMap.anthropic?.apiKey;
      if (!effectiveKey) {
        callbacks.onError(new Error("Anthropic API key is required. Please set your key in Settings."));
        return () => controller.abort();
      }

      const baseUrl = (configMap.anthropic?.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
      const url = `${baseUrl}/v1/messages`;
      const model = effectiveModel || 'claude-3-7-sonnet-latest';

      const formattedMsgs: any[] = [];
      for (const m of params.messages) {
        const role = m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user';
        formattedMsgs.push({ role, content: m.content || '' });
      }

      (async () => {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': effectiveKey,
              'anthropic-version': '2023-06-01',
              'dangerously-allow-browser': 'true',
            },
            body: JSON.stringify({
              model,
              messages: formattedMsgs,
              system: params.systemInstruction || undefined,
              max_tokens: 4096,
              temperature: params.temperature,
              stream: true,
            }),
            signal: controller.signal,
          });

          if (!res.ok) {
            const errText = await res.text();
            logQuotaOrRateLimitError('Chat', model, errText, res.status);
            addDebugLog('Chat:APIError', `[Model: ${model}] Anthropic HTTP ${res.status}: ${errText.slice(0, 200)}`);
            callbacks.onError(new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 200)}`));
            return;
          }

          const reader = res.body?.getReader();
          if (!reader) {
            callbacks.onError(new Error('No response stream available.'));
            return;
          }

          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || !trimmed.startsWith('data: ')) continue;
              const dataStr = trimmed.slice(6);
              try {
                const data = JSON.parse(dataStr);
                if (data.type === 'content_block_delta' && data.delta?.text) {
                  callbacks.onChunk(data.delta.text);
                }
              } catch (_) {}
            }
          }
          callbacks.onDone();
        } catch (err: any) {
          if (err.name !== 'AbortError') {
            logQuotaOrRateLimitError('Chat', model, err);
            addDebugLog('Chat:APIError', `[Model: ${model}] ${err?.message || String(err)}`);
            callbacks.onError(err);
          }
        }
      })();

      return () => controller.abort();
    }

    // 4. Ollama (Local / Host) Provider
    if (effectiveProvider === 'ollama') {
      const baseUrl = (configMap.ollama?.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
      const url = `${baseUrl}/api/chat`;
      const model = effectiveModel || 'llama3.2';

      const formattedMsgs: any[] = [];
      if (params.systemInstruction) {
        formattedMsgs.push({ role: 'system', content: params.systemInstruction });
      }
      for (const m of params.messages) {
        const role = m.role === 'model' ? 'assistant' : m.role;
        formattedMsgs.push({ role, content: m.content || '' });
      }

      (async () => {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              messages: formattedMsgs,
              stream: true,
              options: {
                temperature: params.temperature,
                top_p: params.topP,
              },
            }),
            signal: controller.signal,
          });

          if (!res.ok) {
            const errText = await res.text();
            logQuotaOrRateLimitError('Chat', model, errText, res.status);
            addDebugLog('Chat:APIError', `[Model: ${model}] Ollama HTTP ${res.status}: ${errText.slice(0, 200)}`);
            callbacks.onError(new Error(`Ollama API error (${res.status}): ${errText.slice(0, 200)}`));
            return;
          }

          const reader = res.body?.getReader();
          if (!reader) {
            callbacks.onError(new Error('No response stream available.'));
            return;
          }

          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try {
                const data = JSON.parse(trimmed);
                if (data.message?.content) {
                  callbacks.onChunk(data.message.content);
                }
              } catch (_) {}
            }
          }
          callbacks.onDone();
        } catch (err: any) {
          if (err.name !== 'AbortError') {
            if (isOllamaUnreachableFetchError(err)) {
              const fallback = resolveFallbackDefaultChatProvider();
              addDebugLog(
                'Chat:OllamaFallback',
                `${OLLAMA_UNREACHABLE_MESSAGE} — falling back to default provider "${fallback.provider}" (${fallback.model})`,
              );
              void saveProviderConfig({ activeProvider: fallback.provider });
              if (callbacks.onMetadata) {
                callbacks.onMetadata({
                  ollamaFallbackNotice: OLLAMA_UNREACHABLE_MESSAGE,
                  fallbackProvider: fallback.provider,
                });
              }
              // Check if fallback provider has a key configured; if so, transparently execute the turn on fallback provider
              const hasFallbackKey =
                fallback.provider === 'openrouter'
                  ? Boolean(getOpenRouterApiKey() || keys.openrouter)
                  : Boolean(keys[fallback.provider]);
              if (hasFallbackKey) {
                await streamChat(
                  {
                    ...params,
                    provider: fallback.provider,
                    model: fallback.model,
                  },
                  {
                    ...callbacks,
                    onMetadata: callbacks.onMetadata
                      ? (meta) =>
                          callbacks.onMetadata!({
                            ollamaFallbackNotice: OLLAMA_UNREACHABLE_MESSAGE,
                            fallbackProvider: fallback.provider,
                            ...meta,
                          })
                      : undefined,
                  },
                );
                return;
              }
              callbacks.onError(new Error(OLLAMA_UNREACHABLE_MESSAGE));
              return;
            }
            addDebugLog('Chat:APIError', `[Model: ${model}] ${err?.message || String(err)}`);
            callbacks.onError(err);
          }
        }
      })();

      return () => controller.abort();
    }
  }

  // Web / Server proxy behavior
  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        functionDeclarations: getAllSierraFunctionDeclarations(),
      }),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') && !contentType.includes('application/json')) {
      const text = await res.text();
      logQuotaOrRateLimitError('Chat', effectiveModel, text, res.status);
      addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] Non-stream response (${res.status}): ${text.slice(0, 160)}`);
      callbacks.onError(new Error(`Server returned non-stream response (${res.status}): ${text.slice(0, 120)}`));
      return () => controller.abort();
    }

    if (!res.ok) {
      const errText = await res.text();
      const isQuota429 = logQuotaOrRateLimitError('Chat', effectiveModel, errText, res.status);
      addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] HTTP ${res.status}: ${errText.slice(0, 240)}`);
      if (effectiveProvider === 'gemini' && isQuota429) {
        callbacks.onMetadata?.({
          geminiQuotaExhausted: true,
          failedModel: effectiveModel,
        });
        callbacks.onError(
          new Error(`${GEMINI_QUOTA_EXHAUSTED_MESSAGE} (${res.status}) [${effectiveModel}]: ${errText}`),
        );
        return () => controller.abort();
      }
      callbacks.onError(new Error(`Chat request failed (${res.status}) [${effectiveModel}]: ${errText}`));
      return () => controller.abort();
    }

    callbacks.onMetadata?.({
      answeredModel: effectiveModel,
      provider: effectiveProvider,
    });

    const reader = res.body?.getReader();
    if (!reader) {
      callbacks.onError(new Error('No response stream available.'));
      return () => controller.abort();
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const dataStr = trimmed.slice(5).trim();
            if (!dataStr || dataStr === '[DONE]') continue;
            try {
              const data = JSON.parse(dataStr);
              if (data.error) {
                const isQuota429 = logQuotaOrRateLimitError('Chat', effectiveModel, data.error);
                addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] ${data.error}`);
                if (effectiveProvider === 'gemini' && isQuota429) {
                  callbacks.onMetadata?.({
                    geminiQuotaExhausted: true,
                    failedModel: effectiveModel,
                  });
                  callbacks.onError(
                    new Error(`${GEMINI_QUOTA_EXHAUSTED_MESSAGE} [${effectiveModel}]: ${data.error}`),
                  );
                  return;
                }
                callbacks.onError(new Error(data.error));
                return;
              }
              if (data.toolCall && data.toolCall.name) {
                const outcome = await executeSierraToolCall(data.toolCall.name, data.toolCall.args || {});
                if (!data.suppressToolFallbackText) {
                  callbacks.onChunk(outcome.message);
                }
              }
              if (data.chunk) {
                callbacks.onChunk(data.chunk);
              }
              if (data.metadata && callbacks.onMetadata) {
                callbacks.onMetadata(data.metadata);
              }
              if (data.done) {
                callbacks.onDone();
                return;
              }
            } catch (_) {}
          }
        }
        callbacks.onDone();
      } catch (streamErr: any) {
        if (streamErr.name !== 'AbortError') {
          logQuotaOrRateLimitError('Chat', effectiveModel, streamErr);
          addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] Stream error: ${streamErr?.message || String(streamErr)}`);
          callbacks.onError(streamErr);
        }
      }
    })();
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      if (effectiveProvider === 'ollama' && isOllamaUnreachableFetchError(err)) {
        const fallback = resolveFallbackDefaultChatProvider();
        addDebugLog(
          'Chat:OllamaFallback',
          `${OLLAMA_UNREACHABLE_MESSAGE} — falling back to default provider "${fallback.provider}" (${fallback.model})`,
        );
        void saveProviderConfig({ activeProvider: fallback.provider });
        if (callbacks.onMetadata) {
          callbacks.onMetadata({
            ollamaFallbackNotice: OLLAMA_UNREACHABLE_MESSAGE,
            fallbackProvider: fallback.provider,
          });
        }
        if (fallback.provider && fallback.provider !== 'ollama') {
          streamChat(
            {
              ...params,
              provider: fallback.provider,
              model: fallback.model,
            },
            {
              ...callbacks,
              onMetadata: callbacks.onMetadata
                ? (meta) =>
                    callbacks.onMetadata!({
                      ollamaFallbackNotice: OLLAMA_UNREACHABLE_MESSAGE,
                      fallbackProvider: fallback.provider,
                      ...meta,
                    })
                : undefined,
            },
          );
          return () => controller.abort();
        }
        callbacks.onError(new Error(OLLAMA_UNREACHABLE_MESSAGE));
        return () => controller.abort();
      }
      logQuotaOrRateLimitError('Chat', effectiveModel, err);
      addDebugLog('Chat:APIError', `[Model: ${effectiveModel}] Fetch error: ${err?.message || String(err)}`);
      callbacks.onError(err);
    }
  }

  return () => controller.abort();
}

export async function generateMediaImage(params: {
  prompt: string;
  aspectRatio?: string;
  imageSize?: string;
  personGeneration?: string;
  model?: string;
}): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const keys = getNativeStoredKeys();
    const effectiveKey = keys.gemini;
    if (!effectiveKey) {
      throw new Error("Gemini API key is required for image generation. Please set your key in Settings.");
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${effectiveKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt: params.prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio: params.aspectRatio || "1:1",
        }
      })
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await res.text();
      throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
    }
    const data = await res.json();
    const b64 = data.predictions?.[0]?.bytesBase64Encoded;
    if (b64) {
      return `data:image/jpeg;base64,${b64}`;
    }
    throw new Error(data.error?.message || "Failed to generate image on device");
  }

  const res = await fetch('/api/media/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
  }
  const data = await res.json();
  if (!res.ok || !data.imageUrl) {
    throw new Error(data.error || 'Failed to generate image');
  }
  return data.imageUrl;
}

export async function generateMediaVideo(params: {
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  fps?: number;
  model?: string;
}): Promise<string> {
  const res = await fetch('/api/media/video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
  }
  const data = await res.json();
  if (!res.ok || !data.videoUrl) {
    throw new Error(data.error || 'Failed to generate video');
  }
  return data.videoUrl;
}

export async function fetchLiveVoiceToken(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const keys = getNativeStoredKeys();
    const key = keys.gemini;
    if (!key) {
      throw new Error('Gemini API key is required for Continuous Voice Chat. Please enter your API key in Settings.');
    }
    return key;
  }

  const res = await fetch('/api/live/token', { method: 'POST' });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned non-JSON response (${res.status}): ${text.slice(0, 120)}`);
  }
  const data = await res.json();
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Failed to obtain live voice ephemeral token');
  }
  return data.token;
}
