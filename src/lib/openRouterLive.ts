import {
  CompanionIdentity,
  ContentMode,
  PersonaId,
  buildSierraSystemInstruction,
  getOpenRouterApiKey,
} from './persona';
import { LocalSentenceSplitter } from './localVoiceEngine';
import { addDebugLog } from './debugLogStore';

export const OPENROUTER_DEFAULT_PAID_MODEL =
  'cognitivecomputations/dolphin-mistral-24b-venice-edition';
export const OPENROUTER_MODELS_ENDPOINT = 'https://openrouter.ai/api/v1/models';
export const OPENROUTER_CHAT_COMPLETIONS_ENDPOINT =
  'https://openrouter.ai/api/v1/chat/completions';

export const STORAGE_KEY_OPENROUTER_MODEL_SETTINGS =
  'sierra_openrouter_model_settings_v1';

export interface OpenRouterModelOption {
  id: string;
  name: string;
  isFree: boolean;
  promptPrice: string;
  completionPrice: string;
  contextLength?: number;
}

export type OpenRouterModelDescriptor = OpenRouterModelOption;

export interface OpenRouterModelSettings {
  selectedModel: string;
  customSlug: string;
  customModelSlug: string;
  tryFreeFirst: boolean;
  lastErrorText: string;
  lastErrorModel: string;
}

export const DEFAULT_OPENROUTER_MODEL_SETTINGS: OpenRouterModelSettings = {
  selectedModel: OPENROUTER_DEFAULT_PAID_MODEL,
  customSlug: '',
  customModelSlug: '',
  tryFreeFirst: false,
  lastErrorText: '',
  lastErrorModel: '',
};

export type OpenRouterFreeModelsResponse = OpenRouterModelOption[] & {
  ok: boolean;
  models: OpenRouterModelOption[];
};

let cachedFreeModels: OpenRouterModelOption[] = [];
let lastFreeModelsFetchMs = 0;

function isZeroPriceValue(val: unknown): boolean {
  if (val === 0 || val === '0' || val === '0.0' || val === '0.00') return true;
  if (typeof val === 'number') return val === 0;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return false;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed === 0;
  }
  return false;
}

function attachFreeModelsMeta(list: OpenRouterModelOption[], ok = true): OpenRouterFreeModelsResponse {
  const arr = [...list] as OpenRouterFreeModelsResponse;
  arr.ok = ok;
  arr.models = list;
  return arr;
}

/**
 * Pure filter function for OpenRouter's `/api/v1/models` response.
 * Filters strictly to `:free` model IDs with zero prompt and completion pricing.
 * Never hardcodes retired free models as guaranteed to exist.
 */
export function filterOpenRouterFreeModels(rawPayload: unknown): OpenRouterModelOption[] {
  const rawModels = Array.isArray(rawPayload)
    ? rawPayload
    : rawPayload && typeof rawPayload === 'object' && Array.isArray((rawPayload as any).data)
      ? (rawPayload as any).data
      : [];
  const results: OpenRouterModelOption[] = [];
  const seen = new Set<string>();

  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, any>;
    const id = typeof m.id === 'string' ? m.id.trim() : '';
    if (!id || !id.endsWith(':free') || seen.has(id)) continue;

    const pricing = m.pricing && typeof m.pricing === 'object' ? m.pricing : null;
    if (!pricing) continue;

    const promptZero = isZeroPriceValue(pricing.prompt);
    const completionZero = isZeroPriceValue(pricing.completion);
    if (!promptZero || !completionZero) continue;

    seen.add(id);
    results.push({
      id,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : id,
      isFree: true,
      promptPrice: '0',
      completionPrice: '0',
      contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
    });
  }

  return results;
}

export async function fetchOpenRouterFreeModels(
  forceRefresh = false,
  fetchImpl: typeof fetch = fetch,
): Promise<OpenRouterFreeModelsResponse> {
  const now = Date.now();
  if (!forceRefresh && cachedFreeModels.length > 0 && now - lastFreeModelsFetchMs < 5 * 60 * 1000) {
    return attachFreeModelsMeta(cachedFreeModels, true);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(OPENROUTER_MODELS_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching OpenRouter models`);
    }
    const json = await res.json();
    cachedFreeModels = filterOpenRouterFreeModels(json);
    lastFreeModelsFetchMs = Date.now();
    addDebugLog(
      'OpenRouter:Models',
      `Fetched ${cachedFreeModels.length} live :free models with zero pricing from OpenRouter API`,
    );
    return attachFreeModelsMeta(cachedFreeModels, true);
  } catch (err: any) {
    addDebugLog(
      'OpenRouter:ModelsWarning',
      `Could not fetch free models list: ${err?.message || String(err)}`,
    );
    return attachFreeModelsMeta(cachedFreeModels, false);
  } finally {
    clearTimeout(timeout);
  }
}

export function getCachedOpenRouterFreeModels(): OpenRouterModelOption[] {
  return cachedFreeModels;
}

export function getOpenRouterModelSettings(): OpenRouterModelSettings {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_OPENROUTER_MODEL_SETTINGS };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OPENROUTER_MODEL_SETTINGS);
    if (!raw) return { ...DEFAULT_OPENROUTER_MODEL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<OpenRouterModelSettings>;
    const slug =
      typeof parsed.customSlug === 'string' && parsed.customSlug.trim()
        ? parsed.customSlug.trim()
        : typeof parsed.customModelSlug === 'string'
          ? parsed.customModelSlug.trim()
          : '';
    return {
      selectedModel:
        typeof parsed.selectedModel === 'string' && parsed.selectedModel.trim()
          ? parsed.selectedModel.trim()
          : OPENROUTER_DEFAULT_PAID_MODEL,
      customSlug: slug,
      customModelSlug: slug,
      tryFreeFirst: Boolean(parsed.tryFreeFirst),
      lastErrorText: typeof parsed.lastErrorText === 'string' ? parsed.lastErrorText : '',
      lastErrorModel: typeof parsed.lastErrorModel === 'string' ? parsed.lastErrorModel : '',
    };
  } catch {
    return { ...DEFAULT_OPENROUTER_MODEL_SETTINGS };
  }
}

export function saveOpenRouterModelSettings(
  patch: Partial<OpenRouterModelSettings>,
): OpenRouterModelSettings {
  const current = getOpenRouterModelSettings();
  const nextSlug =
    patch.customSlug !== undefined
      ? patch.customSlug.trim()
      : patch.customModelSlug !== undefined
        ? patch.customModelSlug.trim()
        : current.customSlug;
  const updated: OpenRouterModelSettings = {
    ...current,
    ...patch,
    selectedModel:
      patch.selectedModel !== undefined
        ? patch.selectedModel.trim() || OPENROUTER_DEFAULT_PAID_MODEL
        : current.selectedModel,
    customSlug: nextSlug,
    customModelSlug: nextSlug,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_OPENROUTER_MODEL_SETTINGS, JSON.stringify(updated));
    } catch {}
  }
  return updated;
}

/**
 * Resolves the active OpenRouter model slug based on settings:
 * 1. Custom model slug if non-empty
 * 2. If `tryFreeFirst` is enabled: selectedModel if `:free`, otherwise first available runtime `:free` model
 * 3. `selectedModel` (defaults to `cognitivecomputations/dolphin-mistral-24b-venice-edition`)
 */
export function resolveEffectiveOpenRouterModel(
  settings: OpenRouterModelSettings = getOpenRouterModelSettings(),
  freeModels: OpenRouterModelOption[] = cachedFreeModels,
): string {
  const custom = (settings.customSlug || settings.customModelSlug || '').trim();
  if (custom) {
    return custom;
  }
  if (settings.tryFreeFirst) {
    if (settings.selectedModel && settings.selectedModel.endsWith(':free')) {
      return settings.selectedModel;
    }
    if (freeModels.length > 0) {
      return freeModels[0].id;
    }
  }
  return settings.selectedModel || OPENROUTER_DEFAULT_PAID_MODEL;
}

/**
 * One-tap fallback to the default paid uncensored model (`cognitivecomputations/dolphin-mistral-24b-venice-edition`).
 */
export function fallbackToOpenRouterPaidDefault(reason?: string): string {
  saveOpenRouterModelSettings({
    selectedModel: OPENROUTER_DEFAULT_PAID_MODEL,
    customSlug: '',
    customModelSlug: '',
    tryFreeFirst: false,
    lastErrorText: '',
    lastErrorModel: '',
  });
  addDebugLog(
    'OpenRouter:Fallback',
    `Switched OpenRouter model to paid default: ${OPENROUTER_DEFAULT_PAID_MODEL}${reason ? ` (after: ${reason})` : ''}`,
  );
  return OPENROUTER_DEFAULT_PAID_MODEL;
}

/**
 * Extracts OpenRouter's real error text from HTTP status and response body.
 */
export function parseOpenRouterErrorResponse(
  status: number,
  bodyText: string,
  model: string,
): string {
  let detail = (bodyText || '').trim();
  let providerSuffix = '';
  try {
    const parsed = JSON.parse(detail);
    const errObj = parsed?.error;
    if (errObj) {
      const msg = typeof errObj.message === 'string' ? errObj.message.trim() : '';
      const rawMeta =
        typeof errObj?.metadata?.raw === 'string' ? errObj.metadata.raw.trim() : '';
      const providerName =
        typeof errObj?.metadata?.provider_name === 'string'
          ? errObj.metadata.provider_name.trim()
          : '';
      if (providerName) {
        providerSuffix = ` [Provider: ${providerName}]`;
      }
      const code = errObj.code ? ` (code ${errObj.code})` : '';
      if (msg && rawMeta && !msg.includes(rawMeta)) {
        detail = `${msg} — ${rawMeta}${code}`;
      } else if (msg) {
        detail = `${msg}${code}`;
      }
    }
  } catch {
    // Keep raw text
  }

  if (!detail) {
    detail = `HTTP ${status}`;
  }
  return `OpenRouter (${status}) [${model}]: ${detail}${providerSuffix}`;
}

export interface BuildOpenRouterPromptParams {
  personaId: PersonaId;
  contentMode: ContentMode;
  companionIdentity?: CompanionIdentity;
  identity?: CompanionIdentity;
  customDirectives?: string;
  languageCode?: string;
  accent?: string;
  tone?: string;
  memoryBlock?: string;
  isLiveSpoken?: boolean;
}

/**
 * Builds the OpenRouter system prompt with full parity to Gemini:
 * - Persona + Sierra/Tyler identity
 * - Content mode (SFW / 18+ Mature; adult content applies strictly to consenting adult characters only)
 * - Honesty line
 * - Memory summaries
 * - Language guard
 * - Spoken-style concise rules when used in Live Voice
 */
export function buildOpenRouterSystemPrompt(params: BuildOpenRouterPromptParams): string {
  const identity = params.companionIdentity || params.identity || 'sierra';
  const baseInstruction = buildSierraSystemInstruction(
    params.personaId,
    params.contentMode,
    params.customDirectives || '',
    params.languageCode || 'en-US',
    identity,
    params.accent,
    params.tone,
  );

  const adultCharacterGuard =
    params.contentMode === 'mature'
      ? '\n\n[ADULT CONTENT SCOPE]: 18+ Mature mode is active. Consensual adult/erotic themes, romance, and uncensored language are permitted strictly between consenting adult characters only.'
      : '';

  const memorySection =
    params.memoryBlock && params.memoryBlock.trim()
      ? `\n\n${params.memoryBlock.trim()}`
      : '';

  const spokenFormattingGuard =
    params.isLiveSpoken !== false
      ? '\n\n[SPOKEN LIVE VOICE RULES]: Reply in natural spoken conversational style using short, punchy sentences suitable for immediate text-to-speech playback. Do NOT use bullet lists, numbered lists, markdown formatting, stage directions, asterisks, or emoji.'
      : '';

  return `${baseInstruction}${adultCharacterGuard}${memorySection}${spokenFormattingGuard}`.trim();
}

export interface OpenRouterLiveTurnParams {
  turnId?: number;
  userText?: string;
  userUtterance?: string;
  userTranscript?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  systemPrompt?: string;
  personaId?: PersonaId;
  contentMode?: ContentMode;
  identity?: CompanionIdentity;
  languageCode?: string;
  accent?: string;
  tone?: string;
  customDirectives?: string;
  injectMemory?: boolean;
  sttMs?: number;
  modelOverride?: string;
  freeModelsPool?: OpenRouterModelOption[];
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  abortSignal?: AbortSignal;
  onToken?: (token: string) => void;
  onSentenceReady?: (sentence: string, sentenceIndex: number) => void;
  onSentence?: (sentence: string, sentenceIndex: number) => void;
  onModelError?: (errorMessage: string, failedModel: string) => void;
  fetchImpl?: typeof fetch;
}

export interface OpenRouterLiveTurnResult {
  ok: boolean;
  turnId: number;
  model: string;
  replyText: string;
  fullText: string;
  interrupted: boolean;
  aborted: boolean;
  sttMs: number;
  ttftMs: number;
  ttfaMs: number;
  totalMs: number;
  promptTokens: number;
  completionTokens: number;
  errorMessage?: string;
  errorText?: string;
  usedFallbackModel?: boolean;
}

/**
 * Executes a streaming OpenRouter Live Voice turn:
 * - Last ~12 history messages, max_tokens 200, temperature 0.9, stream=true
 * - Splits streamed tokens at sentence boundaries (. ! ? newline, min ~25 chars)
 * - Immediately emits each sentence via `onSentenceReady` / `onSentence` so TTS starts after the first sentence
 * - Aborts cleanly on barge-in via `AbortSignal`, preserving partial reply text
 */
export async function streamOpenRouterLiveTurn(
  params: OpenRouterLiveTurnParams,
): Promise<OpenRouterLiveTurnResult> {
  const fetchFn = params.fetchImpl || fetch;
  const apiKey = getOpenRouterApiKey();
  const settings = getOpenRouterModelSettings();
  const freePool = params.freeModelsPool && params.freeModelsPool.length > 0 ? params.freeModelsPool : cachedFreeModels;
  const activeModel =
    (params.modelOverride && params.modelOverride.trim()) ||
    resolveEffectiveOpenRouterModel(settings, freePool);

  const turnId = params.turnId ?? 1;
  const sttMs = params.sttMs ?? 0;
  const userMessageText = (
    params.userText ??
    params.userUtterance ??
    params.userTranscript ??
    ''
  ).trim();
  const abortSig = params.signal ?? params.abortSignal;
  const emitSentence = (s: string, idx: number) => {
    params.onSentenceReady?.(s, idx);
    params.onSentence?.(s, idx);
  };

  const resolvedSystemPrompt =
    params.systemPrompt ||
    buildOpenRouterSystemPrompt({
      personaId: params.personaId || 'classy',
      contentMode: params.contentMode || 'sfw',
      companionIdentity: params.identity || 'sierra',
      customDirectives: params.customDirectives,
      languageCode: params.languageCode || 'en-US',
      accent: params.accent,
      tone: params.tone,
      isLiveSpoken: true,
    });

  const turnStartMs = Date.now();
  if (!apiKey) {
    const noKeyMsg =
      'OpenRouter API key is missing. Paste your key in Settings -> OpenRouter API Key.';
    saveOpenRouterModelSettings({
      lastErrorText: noKeyMsg,
      lastErrorModel: activeModel,
    });
    params.onModelError?.(noKeyMsg, activeModel);
    addDebugLog('OpenRouterLive:Error', noKeyMsg);
    return {
      ok: false,
      turnId,
      model: activeModel,
      replyText: '',
      fullText: '',
      interrupted: false,
      aborted: false,
      sttMs,
      ttftMs: 0,
      ttfaMs: 0,
      totalMs: Date.now() - turnStartMs,
      promptTokens: 0,
      completionTokens: 0,
      errorMessage: noKeyMsg,
      errorText: noKeyMsg,
    };
  }

  const recentHistory = (params.history || []).slice(-12).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const messages = [
    { role: 'system', content: resolvedSystemPrompt },
    ...recentHistory,
    { role: 'user', content: userMessageText },
  ];

  const splitter = new LocalSentenceSplitter(25);
  let fullReply = '';
  let sentenceIndex = 0;
  let ttftMs = 0;
  let ttfaMs = 0;
  let promptTokens = Math.max(
    1,
    Math.ceil(messages.reduce((acc, m) => acc + (m.content?.length || 0), 0) / 4),
  );
  let completionTokens = 0;

  const runSingleModelAttempt = async (
    targetModel: string,
  ): Promise<{ ok: boolean; status?: number; errorText?: string }> => {
    const res = await fetchFn(OPENROUTER_CHAT_COMPLETIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://sierra.omniagent.local',
        'X-Title': 'Sierra OmniAgent Live Voice',
      },
      body: JSON.stringify({
        model: targetModel,
        messages,
        stream: true,
        max_tokens: params.maxTokens ?? 200,
        temperature: params.temperature ?? 0.9,
      }),
      signal: abortSig,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const realError = parseOpenRouterErrorResponse(res.status, errBody, targetModel);
      return { ok: false, status: res.status, errorText: realError };
    }

    if (!res.body) {
      return {
        ok: false,
        status: 500,
        errorText: `OpenRouter (500) [${targetModel}]: response body stream is empty`,
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    try {
      while (true) {
        if (abortSig?.aborted) {
          await reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (abortSig?.aborted) {
          await reader.cancel().catch(() => {});
          break;
        }

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() || '';

        for (const rawLine of lines) {
          if (abortSig?.aborted) break;
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          let parsed: any;
          try {
            parsed = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (parsed?.error) {
            const streamErr = parseOpenRouterErrorResponse(
              Number(parsed.error.code) || 500,
              JSON.stringify(parsed),
              targetModel,
            );
            return { ok: false, status: Number(parsed.error.code) || 500, errorText: streamErr };
          }

          if (parsed?.usage) {
            if (typeof parsed.usage.prompt_tokens === 'number') {
              promptTokens = parsed.usage.prompt_tokens;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              completionTokens = parsed.usage.completion_tokens;
            }
          }

          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            if (ttftMs === 0) {
              ttftMs = Math.max(1, Date.now() - turnStartMs);
            }
            fullReply += delta;
            completionTokens++;
            params.onToken?.(delta);

            const readySentences = splitter.pushToken(delta);
            for (const s of readySentences) {
              if (abortSig?.aborted) break;
              if (ttfaMs === 0) {
                ttfaMs = Math.max(1, Date.now() - turnStartMs);
              }
              emitSentence(s, sentenceIndex++);
            }
          }
        }
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {}
    }

    if (!abortSig?.aborted) {
      const remainder = splitter.flushRemainder();
      if (remainder) {
        if (ttfaMs === 0) {
          ttfaMs = Math.max(1, Date.now() - turnStartMs);
        }
        emitSentence(remainder, sentenceIndex++);
      }
    }

    return { ok: true };
  };

  try {
    let finalModel = activeModel;
    let usedFallback = false;
    let attempt = await runSingleModelAttempt(finalModel);

    // If "Try free first" was used on a :free model and it failed (e.g. 429 rate limit / 404),
    // record the real error and automatically fall back to the paid default if not aborted.
    if (
      !attempt.ok &&
      !abortSig?.aborted &&
      settings.tryFreeFirst &&
      finalModel !== OPENROUTER_DEFAULT_PAID_MODEL
    ) {
      const errMsg = attempt.errorText || `Model ${finalModel} failed`;
      addDebugLog(
        'OpenRouterLive:FreeModelError',
        `${errMsg} — auto-falling back to paid default ${OPENROUTER_DEFAULT_PAID_MODEL}`,
      );
      params.onModelError?.(errMsg, finalModel);
      finalModel = OPENROUTER_DEFAULT_PAID_MODEL;
      usedFallback = true;
      attempt = await runSingleModelAttempt(finalModel);
    }

    if (!attempt.ok && !abortSig?.aborted) {
      const errMsg = attempt.errorText || `OpenRouter request failed for model "${finalModel}"`;
      saveOpenRouterModelSettings({
        lastErrorText: errMsg,
        lastErrorModel: finalModel,
      });
      params.onModelError?.(errMsg, finalModel);
      addDebugLog('OpenRouterLive:Error', errMsg);
      return {
        ok: false,
        turnId,
        model: finalModel,
        replyText: fullReply.trim(),
        fullText: fullReply.trim(),
        interrupted: false,
        aborted: false,
        sttMs,
        ttftMs,
        ttfaMs,
        totalMs: Date.now() - turnStartMs,
        promptTokens,
        completionTokens,
        errorMessage: errMsg,
        errorText: errMsg,
        usedFallbackModel: usedFallback,
      };
    }

    if (settings.lastErrorText) {
      saveOpenRouterModelSettings({ lastErrorText: '', lastErrorModel: '' });
    }

    const totalMs = Math.max(1, Date.now() - turnStartMs);
    const interrupted = Boolean(abortSig?.aborted);
    if (ttftMs === 0) ttftMs = totalMs;
    if (ttfaMs === 0) ttfaMs = totalMs;

    if (interrupted) {
      addDebugLog(
        'OpenRouterLive:BargeInAbort',
        `[Turn #${turnId}] Stream aborted via AbortController on barge-in (partialChars=${fullReply.trim().length}, totalMs=${totalMs}ms)`,
      );
    }

    addDebugLog(
      'OpenRouterLive:TurnMetrics',
      `[Turn #${turnId}] model=${finalModel}, sttMs=${sttMs}ms, ttftMs=${ttftMs}ms, ttfaMs=${ttfaMs}ms, totalMs=${totalMs}ms, promptTokens=${promptTokens}, completionTokens=${completionTokens}, interrupted=${interrupted}`,
    );

    return {
      ok: true,
      turnId,
      model: finalModel,
      replyText: fullReply.trim(),
      fullText: fullReply.trim(),
      interrupted,
      aborted: interrupted,
      sttMs,
      ttftMs,
      ttfaMs,
      totalMs,
      promptTokens,
      completionTokens,
      usedFallbackModel: usedFallback,
    };
  } catch (err: any) {
    const isAbort =
      Boolean(abortSig?.aborted) ||
      err?.name === 'AbortError' ||
      String(err?.message || '').toLowerCase().includes('abort');
    const totalMs = Math.max(1, Date.now() - turnStartMs);

    if (isAbort) {
      addDebugLog(
        'OpenRouterLive:BargeInAbort',
        `[Turn #${turnId}] Stream aborted via AbortController on barge-in (partialChars=${fullReply.trim().length}, totalMs=${totalMs}ms)`,
      );
      addDebugLog(
        'OpenRouterLive:TurnMetrics',
        `[Turn #${turnId}] model=${activeModel}, sttMs=${sttMs}ms, ttftMs=${ttftMs}ms, ttfaMs=${ttfaMs}ms, totalMs=${totalMs}ms, promptTokens=${promptTokens}, completionTokens=${completionTokens}, interrupted=true`,
      );
      return {
        ok: true,
        turnId,
        model: activeModel,
        replyText: fullReply.trim(),
        fullText: fullReply.trim(),
        interrupted: true,
        aborted: true,
        sttMs,
        ttftMs,
        ttfaMs,
        totalMs,
        promptTokens,
        completionTokens,
      };
    }

    const errMsg = `OpenRouter error for model "${activeModel}": ${err?.message || String(err)}`;
    saveOpenRouterModelSettings({
      lastErrorText: errMsg,
      lastErrorModel: activeModel,
    });
    params.onModelError?.(errMsg, activeModel);
    addDebugLog('OpenRouterLive:Error', errMsg);
    return {
      ok: false,
      turnId,
      model: activeModel,
      replyText: fullReply.trim(),
      fullText: fullReply.trim(),
      interrupted: false,
      aborted: false,
      sttMs,
      ttftMs,
      ttfaMs,
      totalMs,
      promptTokens,
      completionTokens,
      errorMessage: errMsg,
      errorText: errMsg,
    };
  }
}
