import { addDebugLog } from '../lib/debugLogStore';

export interface ModelCapabilityFlags {
  isLive: boolean;
  supportsSearchGrounding: boolean;
  supportsMapsGrounding: boolean;
  supportsExtendedThinking: boolean;
  supportsResponseSpeed: boolean;
  supportsFunctionCalling: boolean;
}

export interface ModelDefinition extends ModelCapabilityFlags {
  id: string;
  label: string;
  name: string;
  badge?: string;
  /**
   * Optional upstream fallback model ID if the primary preview/next-gen alias
   * returns 404 Not Found from the Generative Language endpoint.
   */
  fallbackApiModelId?: string;
}

export const DEFAULT_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_LIVE_MODEL = 'gemini-3.8-live';

export const STORAGE_KEY_TEXT_MODEL = 'sierra_text_model';
export const STORAGE_KEY_TEXT_CUSTOM_MODEL = 'sierra_text_custom_model';
export const STORAGE_KEY_LIVE_MODEL = 'sierra_live_voice_model';
export const STORAGE_KEY_LIVE_CUSTOM_MODEL = 'sierra_live_voice_custom_model';

export const TEXT_MODELS: ModelDefinition[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    name: 'Gemini 3.5 Flash Lite',
    badge: 'Fast Default',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
    fallbackApiModelId: 'gemini-2.5-flash',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    name: 'Gemini 3.8 Flash',
    badge: 'Next-Gen',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: true,
    supportsExtendedThinking: false,
    supportsResponseSpeed: true,
    supportsFunctionCalling: true,
    fallbackApiModelId: 'gemini-2.5-flash',
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash',
    name: 'Gemini 3.6 Flash',
    badge: 'Balanced',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: true,
    supportsExtendedThinking: false,
    supportsResponseSpeed: true,
    supportsFunctionCalling: true,
    fallbackApiModelId: 'gemini-2.5-flash',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview',
    name: 'Gemini 3.1 Pro Preview',
    badge: 'Reasoning',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: true,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
    fallbackApiModelId: 'gemini-2.5-pro',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview',
    name: 'Gemini 3 Flash Preview',
    badge: 'Fast & Smart',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: true,
    supportsExtendedThinking: false,
    supportsResponseSpeed: true,
    supportsFunctionCalling: true,
    fallbackApiModelId: 'gemini-2.5-flash',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    name: 'Gemini 2.5 Flash',
    badge: 'Stable',
    isLive: false,
    supportsSearchGrounding: true,
    supportsMapsGrounding: true,
    supportsExtendedThinking: false,
    supportsResponseSpeed: true,
    supportsFunctionCalling: true,
  },
];

export const LIVE_MODELS: ModelDefinition[] = [
  {
    id: 'gemini-3.8-live',
    label: 'Gemini 3.8 Live (Ultra-Fast Native Audio)',
    name: 'Gemini 3.8 Live (Ultra-Fast Native Audio)',
    badge: 'Default Live',
    isLive: true,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
  },
  {
    id: 'gemini-3.8-live-extended-thinking',
    label: 'Gemini 3.8 Live (Extended Thinking)',
    name: 'Gemini 3.8 Live (Extended Thinking)',
    badge: 'Deep Live',
    isLive: true,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: true,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
  },
  {
    id: 'gemini-3.1-flash-live-preview',
    label: 'Gemini 3.1 Flash Live (Low-Latency Audio)',
    name: 'Gemini 3.1 Flash Live (Low-Latency Audio)',
    badge: 'Preview',
    isLive: true,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
  },
  {
    id: 'gemini-2.5-flash-live',
    label: 'Gemini 2.5 Flash Live (Real-Time Voice)',
    name: 'Gemini 2.5 Flash Live (Real-Time Voice)',
    badge: 'Stable Live',
    isLive: true,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
  },
  {
    id: 'gemini-2.0-flash-live',
    label: 'Gemini 2.0 Flash Live (Legacy)',
    name: 'Gemini 2.0 Flash Live (Legacy)',
    badge: 'Legacy',
    isLive: true,
    supportsSearchGrounding: true,
    supportsMapsGrounding: false,
    supportsExtendedThinking: false,
    supportsResponseSpeed: false,
    supportsFunctionCalling: true,
  },
];

export const ALL_GEMINI_MODELS: ModelDefinition[] = [...TEXT_MODELS, ...LIVE_MODELS];

export function stripModelsPrefix(model?: string | null): string {
  return String(model || '').trim().replace(/^models\//i, '');
}

export function isLiveModelId(model?: string | null): boolean {
  const clean = stripModelsPrefix(model).toLowerCase();
  if (!clean) return false;
  if (LIVE_MODELS.some((m) => m.id.toLowerCase() === clean)) return true;
  return (
    clean.includes('-live') ||
    clean.endsWith('live') ||
    clean.includes('native-audio')
  );
}

export function isExtendedThinkingLiveModelId(model?: string | null): boolean {
  const clean = stripModelsPrefix(model).toLowerCase();
  return clean === 'gemini-3.8-live-extended-thinking';
}

export function getModelDefinition(model?: string | null): ModelDefinition | undefined {
  const clean = stripModelsPrefix(model).toLowerCase();
  if (!clean) return undefined;
  return ALL_GEMINI_MODELS.find((m) => m.id.toLowerCase() === clean);
}

export function doesModelSupportMapsGrounding(
  model?: string | null,
  provider: string = 'gemini',
): boolean {
  if (provider !== 'gemini') return false;
  const clean = stripModelsPrefix(model).toLowerCase();
  if (!clean) return true;
  if (isLiveModelId(clean)) return false;
  const def = getModelDefinition(clean);
  if (def) return def.supportsMapsGrounding;
  // Custom Gemini 2.0 / 2.5 / 3.x text models support Maps grounding
  return clean.startsWith('gemini-');
}

export function doesModelSupportSearchGrounding(
  model?: string | null,
  provider: string = 'gemini',
): boolean {
  if (provider !== 'gemini') return false;
  const clean = stripModelsPrefix(model).toLowerCase();
  if (!clean) return true;
  const def = getModelDefinition(clean);
  if (def) return def.supportsSearchGrounding;
  return clean.startsWith('gemini-');
}

export function doesModelSupportResponseSpeedConfig(
  model?: string | null,
  provider: string = 'gemini',
): boolean {
  if (provider !== 'gemini') return false;
  const clean = stripModelsPrefix(model).toLowerCase();
  if (!clean) return false;
  // Lite models and preview aliases like gemini-3.5-flash-lite should not have thinkingBudget forced
  if (clean.includes('lite')) return false;
  const def = getModelDefinition(clean);
  if (def) return def.supportsResponseSpeed;
  return clean.includes('gemini-2.5-flash') || clean.includes('gemini-3-flash');
}

export function resolveFallbackApiModelId(model?: string | null): string | null {
  const clean = stripModelsPrefix(model);
  const def = getModelDefinition(clean);
  if (def?.fallbackApiModelId) return def.fallbackApiModelId;
  const lower = clean.toLowerCase();
  if (lower.startsWith('gemini-3.5-flash') || lower.startsWith('gemini-3.6-flash') || lower.startsWith('gemini-3.8-flash')) {
    return 'gemini-2.5-flash';
  }
  return null;
}

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined';
}

export function getStoredTextModel(): string {
  if (!canUseStorage()) return DEFAULT_TEXT_MODEL;
  try {
    const saved = stripModelsPrefix(localStorage.getItem(STORAGE_KEY_TEXT_MODEL));
    if (saved && !isLiveModelId(saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return DEFAULT_TEXT_MODEL;
}

export function setStoredTextModel(model: string): void {
  if (!canUseStorage()) return;
  try {
    const clean = stripModelsPrefix(model) || DEFAULT_TEXT_MODEL;
    localStorage.setItem(STORAGE_KEY_TEXT_MODEL, clean);
  } catch {
    // ignore
  }
}

export function getStoredTextCustomModel(): string {
  if (!canUseStorage()) return '';
  try {
    return stripModelsPrefix(localStorage.getItem(STORAGE_KEY_TEXT_CUSTOM_MODEL));
  } catch {
    return '';
  }
}

export function setStoredTextCustomModel(customModel: string): void {
  if (!canUseStorage()) return;
  try {
    const clean = stripModelsPrefix(customModel);
    if (clean) {
      localStorage.setItem(STORAGE_KEY_TEXT_CUSTOM_MODEL, clean);
    } else {
      localStorage.removeItem(STORAGE_KEY_TEXT_CUSTOM_MODEL);
    }
  } catch {
    // ignore
  }
}

export function getEffectiveTextModel(selectedDropdownModel?: string | null, customOverride?: string | null): string {
  const custom = customOverride !== undefined && customOverride !== null
    ? stripModelsPrefix(customOverride)
    : getStoredTextCustomModel();
  if (custom && !isLiveModelId(custom)) {
    return custom;
  }
  const candidate = stripModelsPrefix(selectedDropdownModel) || getStoredTextModel();
  if (candidate && !isLiveModelId(candidate)) {
    return candidate;
  }
  return DEFAULT_TEXT_MODEL;
}

export function getStoredLiveModel(): string {
  if (!canUseStorage()) return DEFAULT_LIVE_MODEL;
  try {
    const saved = stripModelsPrefix(localStorage.getItem(STORAGE_KEY_LIVE_MODEL));
    if (saved && isLiveModelId(saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return DEFAULT_LIVE_MODEL;
}

export function setStoredLiveModel(model: string): void {
  if (!canUseStorage()) return;
  try {
    const clean = stripModelsPrefix(model);
    const next = clean && isLiveModelId(clean) ? clean : DEFAULT_LIVE_MODEL;
    localStorage.setItem(STORAGE_KEY_LIVE_MODEL, next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sierra_live_model_updated', { detail: { model: next } }));
    }
  } catch {
    // ignore
  }
}

export function getStoredLiveCustomModel(): string {
  if (!canUseStorage()) return '';
  try {
    return stripModelsPrefix(localStorage.getItem(STORAGE_KEY_LIVE_CUSTOM_MODEL));
  } catch {
    return '';
  }
}

export function setStoredLiveCustomModel(customModel: string): void {
  if (!canUseStorage()) return;
  try {
    const clean = stripModelsPrefix(customModel);
    if (clean) {
      localStorage.setItem(STORAGE_KEY_LIVE_CUSTOM_MODEL, clean);
    } else {
      localStorage.removeItem(STORAGE_KEY_LIVE_CUSTOM_MODEL);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sierra_live_model_updated', {
          detail: { customModel: clean, effectiveModel: getEffectiveLiveModel(undefined, clean) },
        }),
      );
    }
  } catch {
    // ignore
  }
}

export function getEffectiveLiveModel(selectedDropdownModel?: string | null, customOverride?: string | null): string {
  const custom = customOverride !== undefined && customOverride !== null
    ? stripModelsPrefix(customOverride)
    : getStoredLiveCustomModel();
  if (custom) {
    return custom;
  }
  const candidate = stripModelsPrefix(selectedDropdownModel) || getStoredLiveModel();
  if (candidate && isLiveModelId(candidate)) {
    return candidate;
  }
  return DEFAULT_LIVE_MODEL;
}

export function isQuotaOrRateLimitError(errorOrMessage: unknown, statusCode?: number): boolean {
  if (statusCode === 429) return true;
  const msg = typeof errorOrMessage === 'string'
    ? errorOrMessage
    : (errorOrMessage as any)?.message || String(errorOrMessage || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  );
}

/**
 * Surfaces quota / 429 errors in the persistent debug log with the model name included.
 */
export function logQuotaOrRateLimitError(
  stage: string,
  model: string,
  errorOrMessage: unknown,
  statusCode?: number,
): boolean {
  const msg = typeof errorOrMessage === 'string'
    ? errorOrMessage
    : (errorOrMessage as any)?.message || String(errorOrMessage || '');
  const cleanModel = stripModelsPrefix(model) || 'unknown-model';
  if (isQuotaOrRateLimitError(msg, statusCode)) {
    addDebugLog(
      `${stage}:Quota429`,
      `[Model: ${cleanModel}] Quota/429 error${statusCode ? ` (HTTP ${statusCode})` : ''}: ${msg.slice(0, 320)}`,
    );
    return true;
  }
  return false;
}
