import React, { useState, useRef, useEffect } from 'react';
import { auth, db, useSafeAuthState } from '../lib/firebase';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, doc, updateDoc, deleteDoc, getDocs, getDoc, setDoc } from 'firebase/firestore';
import { MODELS } from '../lib/gemini';
import {
  TEXT_MODELS,
  DEFAULT_TEXT_MODEL,
  doesModelSupportMapsGrounding,
  logQuotaOrRateLimitError,
  getEffectiveTextModel,
} from '../config/models';
import {
  streamChat,
  generateMediaImage,
  generateMediaVideo,
  useActiveProviderConfig,
  saveProviderConfig,
  getResponseSpeed,
  setResponseSpeed,
  doesModelSupportResponseSpeed,
  PROVIDER_METADATA,
  OLLAMA_UNREACHABLE_MESSAGE,
  GEMINI_QUOTA_EXHAUSTED_MESSAGE,
  isGeminiQuotaExhaustedError,
  isOllamaUnreachableFetchError,
  formatOllamaConnectionError,
  type ProviderId,
  type ResponseSpeedLevel,
} from '../lib/providers';
import {
  OPENROUTER_DEFAULT_PAID_MODEL,
  fetchOpenRouterFreeModels,
  getOpenRouterModelSettings,
  saveOpenRouterModelSettings,
  resolveEffectiveOpenRouterModel,
  fallbackToOpenRouterPaidDefault,
  formatOpenRouterFreeModelLabel,
  type OpenRouterModelDescriptor,
} from '../lib/openRouterLive';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ScrollArea } from './ui/scroll-area';
import { Send, User, Bot, Paperclip, Search, MapPin, Loader2, Image as ImageIcon, Sparkles, Mic, MicOff, Wand2, Download, Trash2, Edit2, Check, X, FileIcon, XCircle, MessageSquare, MessagesSquare, ChevronDown, ChevronUp, ExternalLink, Globe, Video, Plus, Sidebar, History, Copy, CheckCheck, Settings, Volume2, VolumeX, Heart, Flame, ShieldCheck } from 'lucide-react';
import { ChatMessage } from '../types';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Slider } from "./ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./ui/tooltip";
import { Switch } from "./ui/switch";
import { 
  ASPECT_RATIOS, 
  IMAGE_SIZES, 
  VIDEO_RESOLUTIONS, 
  VIDEO_MODELS, 
  CHAT_MODELS, 
  VIDEO_FPS, 
  SIERRA_SAFETY_SETTINGS, 
  SIERRA_CORE_PERSONA,
  CONTENT_MODES,
  buildSierraSystemInstruction,
  ContentMode,
  isGeminiLiveModel
} from '../lib/gemini';
import { useContentMode } from '../lib/contentModeStore';
import { 
  getActiveIdentity, 
  setActiveIdentity, 
  getActivePersonaId, 
  setActivePersonaId, 
  isChatSpeechEnabled, 
  setChatSpeechEnabled,
  UNIFIED_PERSONAS,
  IDENTITIES,
  OPEN_VOICE_POOL,
  getChatVoiceConfig,
  migrateVoiceConfigs,
  getVoiceForPersona,
  logSessionStartSummary,
  type CompanionIdentity,
  type PersonaId
} from '../lib/persona';
import { speakTextChatReply, stopSpeaking, subscribeSpeakingStatus } from '../lib/ttsService';
import { PersonaVoiceModal } from './PersonaVoiceModal';
import { addDebugLog } from '../lib/debugLogStore';
import {
  getStoredChatSessions,
  saveStoredChatSessions,
  getActiveSessionId,
  setActiveSessionId as setStoreActiveSessionId,
  getStoredMessages,
  saveStoredMessages,
  createStoredSession,
  renameStoredSession,
  deleteStoredSession,
  clearStoredMessages,
  subscribeChatStore,
  deriveChatTitleFromMessage,
} from '../lib/chatStore';
import { Square } from 'lucide-react';

const PERSONAS = [
  {
    id: 'sierra-companion',
    name: 'Sierra (Companion)',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on being a warm, perceptive, and naturally conversational companion. Share authentic dialogue, thoughtful humor, and supportive, engaging discussion on whatever is on the user's mind.`,
    icon: Sparkles
  },
  {
    id: 'sierra-intimate',
    name: 'Sierra (Romance & Intimacy)',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on intimate companionship, deep emotional vulnerability, playful flirtation, and romantic chemistry. Be passionate, candid, attentive, and fully engaged in consensual adult roleplay without preachy disclaimers.`,
    icon: Heart
  },
  {
    id: 'sierra-creative',
    name: 'Sierra (Creative & Roleplay)',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on rich storytelling, character nuance, vivid creative writing, and immersive consensual adult roleplay. Embrace emotional complexity, sensory detail, and imaginative depth.`,
    icon: ImageIcon
  },
  {
    id: 'sierra-architect',
    name: 'Sierra (Architect & Code)',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on deep reasoning, software architecture, technical problem solving, clean code, and strategic clarity. Be articulate, rigorous, and efficient without losing your personable voice.`,
    icon: Wand2
  },
  {
    id: 'omni',
    name: 'OmniAgent (Classic)',
    instruction: "You are OmniAgent, a versatile and capable AI assistant. Be concise, helpful, and insightful.",
    icon: Sparkles
  }
];

function GroundingMetadata({ metadata }: { metadata: any }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const chunks = metadata?.groundingChunks || [];
  const hasWebChunks = chunks.some((c: any) => c.web);

  if (!hasWebChunks) return null;

  return (
    <div className="mt-8 pt-6 border-t border-zinc-800/50 space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[9px] font-black text-zinc-600 uppercase tracking-[0.3em]">Response Metadata</span>
        <div className="h-px flex-1 bg-zinc-800/30" />
      </div>
      <button 
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 text-[10px] font-bold text-zinc-500 uppercase tracking-[0.2em] hover:text-zinc-300 transition-colors group w-full"
      >
        <div className="w-4 h-4 rounded bg-zinc-800 flex items-center justify-center group-hover:bg-zinc-700 transition-colors">
          <Globe className="w-2.5 h-2.5" />
        </div>
        <span>Sources & Grounding</span>
        <div className="flex-1 h-px bg-zinc-800/50 mx-2" />
        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      
      <AnimatePresence>
        {isExpanded && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {chunks.map((chunk: any, i: number) => (
                chunk.web && (
                  <a 
                    key={i} 
                    href={chunk.web.uri} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 p-2 rounded-lg bg-zinc-900/50 hover:bg-zinc-800 border border-zinc-800/50 transition-all group"
                  >
                    <div className="w-6 h-6 rounded bg-zinc-800 flex items-center justify-center shrink-0 border border-zinc-700/30">
                      <Globe className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-medium text-zinc-300 truncate">{chunk.web.title || chunk.web.uri}</p>
                      <p className="text-[9px] text-zinc-500 truncate">{new URL(chunk.web.uri).hostname}</p>
                    </div>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-0 group-hover:opacity-50 transition-opacity" />
                  </a>
                )
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  return (
    <Button
      size="sm"
      variant="ghost"
      className={cn(
        "h-8 px-3 gap-2 text-xs font-medium transition-all duration-200",
        copied 
          ? "text-green-400 bg-green-400/10 border border-green-400/20" 
          : "text-zinc-400 hover:text-zinc-200 bg-zinc-900/50 hover:bg-zinc-800 border border-zinc-800"
      )}
      onClick={handleCopy}
    >
      {copied ? (
        <>
          <CheckCheck className="w-3.5 h-3.5" />
          <span>Copied!</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" />
          <span>Copy Code</span>
        </>
      )}
    </Button>
  );
}

function SpeakButton({ text }: { text: string }) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    return () => {
      if (utteranceRef.current) {
        window.speechSynthesis?.cancel();
      }
    };
  }, []);

  const handleSpeak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast.error("Text-to-speech is not supported in this browser.");
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    // Cancel any ongoing speech
    window.speechSynthesis.cancel();

    // Clean text for natural speech (remove markdown symbols, URLs, excessive punctuation)
    const cleanText = text
      .replace(/```[\s\S]*?```/g, ' [Code omitted] ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_#~>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utteranceRef.current = utterance;

    // Pick the most natural, human-like voice available
    const voices = window.speechSynthesis.getVoices();
    const naturalVoice = voices.find(v => 
      (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Samantha') || v.name.includes('Jenny') || v.name.includes('Neural')) &&
      v.lang.startsWith('en')
    ) || voices.find(v => v.lang.startsWith('en'));

    if (naturalVoice) {
      utterance.voice = naturalVoice;
    }

    // Natural conversation settings: standard natural pitch and human conversational rate
    utterance.rate = 1.0;
    utterance.pitch = 1.02;

    utterance.onend = () => {
      setIsSpeaking(false);
    };

    utterance.onerror = (e) => {
      console.warn("TTS error:", e);
      setIsSpeaking(false);
    };

    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <Button
      size="sm"
      variant="ghost"
      className={cn(
        "h-7 px-2 text-[10px] font-bold uppercase tracking-widest gap-1.5 transition-colors",
        isSpeaking ? "text-purple-400 bg-purple-400/10" : "text-zinc-500 hover:text-zinc-300"
      )}
      onClick={handleSpeak}
      title={isSpeaking ? "Stop Reading" : "Read Aloud"}
    >
      {isSpeaking ? (
        <>
          <VolumeX className="w-3 h-3" />
          Stop
        </>
      ) : (
        <>
          <Volume2 className="w-3 h-3" />
          Speak
        </>
      )}
    </Button>
  );
}

const MAX_MESSAGE_LENGTH = 4000;

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null, silent = false) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo: auth?.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  
  const rawError = errInfo.error.toLowerCase();
  let friendlyMsg = "Database error occurred.";
  
  if (rawError.includes('permission') || rawError.includes('insufficient')) {
    friendlyMsg = "Access Denied: You don't have permission for this action.";
  } else if (rawError.includes('quota')) {
    friendlyMsg = "Quota Exceeded: Database usage limit reached.";
  } else if (rawError.includes('offline')) {
    friendlyMsg = "Connection Error: You appear to be offline.";
  }

  if (silent) {
    toast.error(friendlyMsg);
    return;
  }
  
  throw new Error(JSON.stringify(errInfo));
}

import { useUI } from '../contexts/UIContext';

export type SettingsSectionId = 'live' | 'chat' | 'persona' | 'keys' | 'advanced';

export default function ChatInterface({
  onOpenSettings,
}: {
  onOpenSettings?: (section?: SettingsSectionId) => void;
} = {}) {
  const [user] = useSafeAuthState();
  const { 
    isSidebarOpen, setIsSidebarOpen, toggleSidebar,
    isImageModalOpen, setIsImageModalOpen,
    isVideoModalOpen, setIsVideoModalOpen,
    isClearDialogOpen, setIsClearDialogOpen,
    isParamsOpen, setIsParamsOpen, toggleParams,
    isRenaming, setIsRenaming
  } = useUI();

  // Session Management State (Persisted in chatStore)
  const [sessionId, setSessionId] = useState<string>(() => getActiveSessionId());
  const [sessionTitle, setSessionTitle] = useState<string>("New Chat");
  const [newTitle, setNewTitle] = useState("");
  const [isClearing, setIsClearing] = useState(false);
  const [isMultiTurn, setIsMultiTurn] = useState(true);
  const [isTopMenuOpen, setIsTopMenuOpen] = useState(false);

  // Load initial messages from persistent local storage
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const initId = getActiveSessionId();
    return getStoredMessages(initId);
  });

  // Track real-time audio playback status for Stop button
  const [isCurrentlySpeaking, setIsCurrentlySpeaking] = useState<boolean>(false);
  useEffect(() => {
    return subscribeSpeakingStatus((speaking) => {
      setIsCurrentlySpeaking(speaking);
    });
  }, []);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageListContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const [useSearch, setUseSearch] = useState(true);
  const [useMaps, setUseMaps] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const recognitionRef = useRef<any>(null);

  // Stop speech when component unmounts (tab switch)
  useEffect(() => {
    return () => {
      stopSpeaking('Tab changed / Chat unmounted');
    };
  }, []);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('sierra_selected_persona')) || getActivePersonaId();
  });
  const [companionIdentity, setCompanionIdentity] = useState<CompanionIdentity>(() => {
    return getActiveIdentity();
  });
  const [isChatSpeechActive, setIsChatSpeechActive] = useState<boolean>(() => {
    return isChatSpeechEnabled();
  });
  const [chatVoiceId, setChatVoiceId] = useState<string>(() => {
    return getChatVoiceConfig().voiceId;
  });
  const [chatAccent, setChatAccent] = useState<string>(() => {
    return getChatVoiceConfig().accent || 'Default';
  });
  const [chatTone, setChatTone] = useState<string>(() => {
    return getChatVoiceConfig().tone || 'Default';
  });
  const [isPersonaModalOpen, setIsPersonaModalOpen] = useState(false);
  const [isChatVoiceModalOpen, setIsChatVoiceModalOpen] = useState(false);

  useEffect(() => {
    migrateVoiceConfigs();
    const cfg = getChatVoiceConfig();
    setChatVoiceId(cfg.voiceId);
    setChatAccent(cfg.accent || 'Default');
    setChatTone(cfg.tone || 'Default');

    const handleVoiceChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const nextIdentity = detail?.identity || getActiveIdentity();
      const nextPersona = detail?.personaId || getActivePersonaId();
      setCompanionIdentity(nextIdentity);
      setSelectedPersonaId(nextPersona);
      const updatedCfg = getChatVoiceConfig(nextPersona as any, nextIdentity);
      setChatVoiceId(updatedCfg.voiceId);
      setChatAccent(updatedCfg.accent || 'Default');
      setChatTone(updatedCfg.tone || 'Default');
    };

    window.addEventListener('sierra-voice-config-changed', handleVoiceChanged as EventListener);
    return () => {
      window.removeEventListener('sierra-voice-config-changed', handleVoiceChanged as EventListener);
    };
  }, []);

  const handlePersonaChange = (id: string) => {
    setSelectedPersonaId(id);
    setActivePersonaId(id);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sierra_selected_persona', id);
    }
  };
  
  // Shared Provider and Model Store (Synchronized with Settings)
  const {
    activeProvider,
    selectedModel: activeProviderModel,
    providerMeta: activeProviderMeta,
    models: providerModels,
    setProvider: setActiveChatProvider,
    setModel: setActiveProviderModel,
  } = useActiveProviderConfig();

  const [openRouterSettings, setOpenRouterSettings] = useState(() => getOpenRouterModelSettings());
  const [openRouterFreeModels, setOpenRouterFreeModels] = useState<OpenRouterModelDescriptor[]>([]);
  const [openRouterLastError, setOpenRouterLastError] = useState<string | null>(null);
  const [lastAnsweredModel, setLastAnsweredModel] = useState<string | null>(null);
  const [geminiQuotaExhausted, setGeminiQuotaExhausted] = useState<boolean>(false);

  // Sierra Content Mode State (Shared Store: SFW vs. Mature / Adult 18+, persisted under 'sierra_content_mode')
  const [contentMode, setContentMode] = useContentMode();

  useEffect(() => {
    if (activeProvider === 'openrouter') {
      fetchOpenRouterFreeModels()
        .then((freeList) => setOpenRouterFreeModels(freeList))
        .catch(() => {});
    }
  }, [activeProvider]);

  const resolveSafeChatModel = (candidateModel?: string, prov: string = activeProvider): string => {
    if (prov === 'openrouter') {
      return resolveEffectiveOpenRouterModel(getOpenRouterModelSettings(), openRouterFreeModels, contentMode);
    }
    if (!candidateModel || isGeminiLiveModel(candidateModel)) {
      return MODELS.CHAT_FLASH;
    }
    return candidateModel;
  };

  const [selectedModelId, setSelectedModelId] = useState<string>(() =>
    resolveSafeChatModel(activeProviderModel, activeProvider),
  );
  const hasShownLiveModelToastRef = useRef<boolean>(false);

  useEffect(() => {
    if (activeProvider === 'openrouter') {
      const resolvedOrModel = resolveEffectiveOpenRouterModel(
        openRouterSettings,
        openRouterFreeModels,
        contentMode,
      );
      setSelectedModelId(resolvedOrModel);
      return;
    }
    if (activeProviderModel) {
      if (isGeminiLiveModel(activeProviderModel)) {
        setSelectedModelId(MODELS.CHAT_FLASH);
        if (!hasShownLiveModelToastRef.current) {
          hasShownLiveModelToastRef.current = true;
          toast.info(`"${activeProviderModel}" is a Live Voice model. Text chat automatically uses ${MODELS.CHAT_FLASH}.`, {
            duration: 5000,
          });
        }
      } else {
        setSelectedModelId(activeProviderModel);
      }
    }
  }, [activeProviderModel, activeProvider, contentMode, openRouterSettings.selectedModel, openRouterSettings.customSlug, openRouterSettings.tryFreeFirst]);

  const handleModelChange = (modelId: string) => {
    if (isGeminiLiveModel(modelId)) {
      if (!hasShownLiveModelToastRef.current) {
        hasShownLiveModelToastRef.current = true;
        toast.info(`"${modelId}" is a Live Voice model. Switching text chat to ${MODELS.CHAT_FLASH}.`, {
          duration: 5000,
        });
      }
      setSelectedModelId(MODELS.CHAT_FLASH);
      setActiveProviderModel(MODELS.CHAT_FLASH);
      return;
    }
    setSelectedModelId(modelId);
    setActiveProviderModel(modelId);
    if (activeProvider === 'openrouter') {
      // Manual selection of a model (including manual selection of a :free model) persists the user's choice
      const next = saveOpenRouterModelSettings({
        selectedModel: modelId,
        customSlug: '',
        tryFreeFirst: modelId.endsWith(':free') ? false : openRouterSettings.tryFreeFirst,
      });
      setOpenRouterSettings(next);
      setOpenRouterLastError(null);
    }
  };

  const baseProviderModels = (providerModels.length > 0 ? providerModels : TEXT_MODELS).filter(
    (m) => !isGeminiLiveModel(m.id)
  );
  const availableChatModels = React.useMemo(() => {
    if (activeProvider !== 'openrouter') return baseProviderModels;
    const merged = baseProviderModels.map((m) =>
      m.id.endsWith(':free') ? { ...m, name: formatOpenRouterFreeModelLabel(m.name) } : m,
    );
    const seen = new Set(merged.map((m) => m.id));
    for (const fm of openRouterFreeModels) {
      if (!seen.has(fm.id)) {
        seen.add(fm.id);
        merged.push({ id: fm.id, name: formatOpenRouterFreeModelLabel(fm.name) });
      }
    }
    const customSlug = openRouterSettings.customSlug.trim();
    if (customSlug && !seen.has(customSlug)) {
      seen.add(customSlug);
      merged.unshift({ id: customSlug, name: `${customSlug} (Custom Override)` });
    }
    return merged;
  }, [activeProvider, baseProviderModels, openRouterFreeModels, openRouterSettings.customSlug]);
  const [sessions, setSessions] = useState<{ id: string; title: string; timestamp: any }[]>([]);

  useEffect(() => {
    const cfg = getChatVoiceConfig(selectedPersonaId as any, companionIdentity);
    setChatVoiceId(cfg.voiceId);
    setChatAccent(cfg.accent || 'Default');
    setChatTone(cfg.tone || 'Default');
    logSessionStartSummary('Chat', companionIdentity, selectedPersonaId, contentMode, cfg.voiceId);
  }, [sessionId, companionIdentity, selectedPersonaId, contentMode]);

  const handleContentModeChange = (mode: ContentMode) => {
    setContentMode(mode);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sierra_content_mode', mode);
    }
    toast.success(
      mode === 'mature'
        ? "Mature / Adult Mode (18+) activated: Intimacy, flirtation & adult roleplay enabled."
        : "SFW Mode activated: Everyday conversational companionship."
    );
  };

  // Model Parameters
  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.9);
  const [topK, setTopK] = useState(40);
  const [responseSpeed, setResponseSpeedState] = useState<ResponseSpeedLevel>(() => getResponseSpeed());

  const handleResponseSpeedChange = (level: ResponseSpeedLevel) => {
    setResponseSpeedState(level);
    setResponseSpeed(level);
  };

  useEffect(() => {
    setIsSettingsAnimating(true);
    const timer = setTimeout(() => setIsSettingsAnimating(false), 1000);
    return () => clearTimeout(timer);
  }, [temperature, topP, topK, responseSpeed]);
  const [isSettingsAnimating, setIsSettingsAnimating] = useState(false);
  const [streamingContent, setStreamingContent] = useState<string>('');
  const [streamingMetadata, setStreamingMetadata] = useState<any>(null);

  const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB
  const SUPPORTED_TYPES = {
    'image/*': 'Images (PNG, JPEG, WebP)',
    'video/*': 'Videos (MP4, MOV, WebM)',
    'audio/*': 'Audio (MP3, WAV, AAC)',
    'application/pdf': 'PDF Documents',
    'text/*': 'Text Files',
    '.csv': 'CSV Data',
    '.json': 'JSON Data'
  };

  // Multimodal State
  const [attachments, setAttachments] = useState<{ file: File; preview: string; type: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Image Generation Modal State
  const [imagePrompt, setImagePrompt] = useState('');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<string>("16:9");
  const [imageQuality, setImageQuality] = useState<string>("1K");
  const [imageModel, setImageModel] = useState<string>(MODELS.IMAGE_PRO);
  const [imagePersonGeneration, setImagePersonGeneration] = useState<string>("ALLOW_ADULT");
  const [imageFormat, setImageFormat] = useState<string>("image/png");
  
  // Video Generation Modal State
  const [videoPrompt, setVideoPrompt] = useState('');
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [videoAspectRatio, setVideoAspectRatio] = useState<string>("16:9");
  const [videoResolution, setVideoResolution] = useState<string>("1080p");
  const [videoFps, setVideoFps] = useState<number>(30);
  const [videoModel, setVideoModel] = useState<string>(MODELS.VIDEO_PRO);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);

  const openImageModal = () => {
    // Pre-fill prompt with current input or last message if input is empty
    if (input.trim()) {
      setImagePrompt(input);
    } else if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      setImagePrompt(lastMsg.content.substring(0, 200));
    }
    setIsImageModalOpen(true);
    setGeneratedImageUrl(null);
  };

  const handleGenerateImage = async () => {
    if (!imagePrompt.trim() || isGeneratingImage) return;
    setIsGeneratingImage(true);
    setGeneratedImageUrl(null);

    try {
      const url = await generateMediaImage({
        prompt: imagePrompt,
        aspectRatio: imageAspectRatio,
        imageSize: imageQuality,
        personGeneration: imagePersonGeneration,
        model: imageModel,
      });

      setGeneratedImageUrl(url);
      
      // Save to chat
      if (user && db) {
        await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), {
          role: 'model',
          content: `Generated image for: "${imagePrompt}"`,
          timestamp: Date.now(),
          attachments: [url]
        });
      } else {
        setMessages(prev => [...prev, {
          id: `img-${Date.now()}`,
          role: 'model',
          content: `Generated image for: "${imagePrompt}"`,
          timestamp: Date.now(),
          attachments: [url]
        }]);
      }
      toast.success("Image generated and added to chat!");
    } catch (error: any) {
      console.error("Image generation error:", error);
      toast.error(error.message || "Failed to generate image.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const openVideoModal = (prompt?: string | React.MouseEvent) => {
    if (typeof prompt === 'string' && prompt.trim()) {
      setVideoPrompt(prompt);
    } else if (input.trim()) {
      setVideoPrompt(input);
    } else if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      setVideoPrompt(lastMsg.content.substring(0, 200));
    }
    setIsVideoModalOpen(true);
    setGeneratedVideoUrl(null);
  };

  const handleGenerateVideo = async () => {
    if (!videoPrompt.trim() || isGeneratingVideo) return;
    setIsGeneratingVideo(true);
    setVideoProgress(15);
    setGeneratedVideoUrl(null);

    try {
      const progressInterval = setInterval(() => {
        setVideoProgress(prev => {
          if (prev === null) return 15;
          if (prev < 90) return prev + 10;
          return prev;
        });
      }, 7000);

      const videoUrl = await generateMediaVideo({
        prompt: videoPrompt,
        aspectRatio: videoAspectRatio,
        resolution: videoResolution,
        fps: videoFps,
        model: videoModel,
      });

      clearInterval(progressInterval);
      setVideoProgress(100);
      setGeneratedVideoUrl(videoUrl);

      // Save to chat
      if (user && db) {
        await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), {
          role: 'model',
          content: `Generated video for: "${videoPrompt}"`,
          videoUrl: videoUrl,
          timestamp: Date.now(),
        });
      } else {
        setMessages(prev => [...prev, {
          id: `vid-${Date.now()}`,
          role: 'model',
          content: `Generated video for: "${videoPrompt}"`,
          videoUrl: videoUrl,
          timestamp: Date.now(),
        }]);
      }
      toast.success("Video generated and added to chat!");
    } catch (error: any) {
      console.error("Video generation error:", error);
      toast.error(error.message || "Failed to generate video.");
    } finally {
      setIsGeneratingVideo(false);
      setVideoProgress(null);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("Speech recognition is not supported in this browser.");
      return;
    }

    recognitionRef.current = new SpeechRecognition();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;
    recognitionRef.current.lang = 'en-US';

    recognitionRef.current.onstart = () => {
      setIsListening(true);
      setInterimTranscript('');
    };
    recognitionRef.current.onend = () => {
      setIsListening(false);
      setInterimTranscript('');
    };
    recognitionRef.current.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
      setInterimTranscript('');
      if (event.error === 'not-allowed') {
        toast.error("Microphone access denied.");
      } else {
        toast.error("Speech recognition error: " + event.error);
      }
    };

    recognitionRef.current.onresult = (event: any) => {
      let finalTranscript = '';
      let currentInterim = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          currentInterim += event.results[i][0].transcript;
        }
      }

      if (finalTranscript) {
        setInput(prev => prev + (prev.length > 0 ? ' ' : '') + finalTranscript);
      }
      setInterimTranscript(currentInterim);
    };

    recognitionRef.current.start();
  };

  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const validateAndProcessFile = (file: File) => {
    const isSupported = 
      file.type.startsWith('image/') || 
      file.type.startsWith('video/') || 
      file.type.startsWith('audio/') || 
      file.type === 'application/pdf' || 
      file.type.startsWith('text/') ||
      file.name.endsWith('.csv') ||
      file.name.endsWith('.json');

    if (!isSupported) {
      toast.error(`"${file.name}" is not a supported file type.`, {
        description: `Supported: ${Object.values(SUPPORTED_TYPES).join(', ')}`
      });
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      toast.error(`"${file.name}" is too large.`, {
        description: `Maximum file size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.`
      });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setAttachments(prev => [...prev, {
        file,
        preview: reader.result as string,
        type: file.type || 'text/plain'
      }]);
    };
    reader.onerror = () => {
      toast.error(`Failed to read "${file.name}".`);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    files.forEach(validateAndProcessFile);
  };

  const handleFileClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    files.forEach(validateAndProcessFile);
    
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // Persist parameters to Firestore
  useEffect(() => {
    if (!user || !db || !sessionId) return;

    const timer = setTimeout(async () => {
      try {
        const sessionDocRef = doc(db, `users/${user.uid}/sessions/${sessionId}`);
        await setDoc(sessionDocRef, {
          temperature,
          topP,
          topK
        }, { merge: true });
      } catch (error) {
        console.error("Error persisting parameters:", error);
      }
    }, 1000); // Debounce 1s

    return () => clearTimeout(timer);
  }, [user, db, sessionId, temperature, topP, topK]);

  // Sync with chatStore for local offline and tab persistence
  useEffect(() => {
    // If not authenticated with Firestore, load from local chatStore
    if (!user || !db) {
      const localMsgs = getStoredMessages(sessionId);
      setMessages(localMsgs);
      const localSessions = getStoredChatSessions();
      setSessions(localSessions.map((s) => ({ id: s.id, title: s.title, timestamp: s.timestamp })));
      const activeMeta = localSessions.find((s) => s.id === sessionId);
      if (activeMeta) {
        setSessionTitle(activeMeta.title);
      }
    }
  }, [sessionId, user, db]);

  // Subscribe to chatStore changes
  useEffect(() => {
    return subscribeChatStore(() => {
      if (!user || !db) {
        const localSessions = getStoredChatSessions();
        setSessions(localSessions.map((s) => ({ id: s.id, title: s.title, timestamp: s.timestamp })));
        const activeMeta = localSessions.find((s) => s.id === sessionId);
        if (activeMeta && activeMeta.title) {
          setSessionTitle(activeMeta.title);
        }
      }
    });
  }, [user, db, sessionId]);

  // Fetch Firestore session title if user logged in
  useEffect(() => {
    if (!user || !db || !sessionId) return;

    const sessionDocRef = doc(db, `users/${user.uid}/sessions/${sessionId}`);
    const unsubscribe = onSnapshot(sessionDocRef, async (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSessionTitle(data.title || "New Chat");
        
        // Load persisted parameters if they exist
        if (data.temperature !== undefined) setTemperature(data.temperature);
        if (data.topP !== undefined) setTopP(data.topP);
        if (data.topK !== undefined) setTopK(data.topK);
      } else {
        // Initialize session doc if it doesn't exist
        try {
          await setDoc(sessionDocRef, { title: "New Chat", createdAt: serverTimestamp() }, { merge: true });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/sessions/${sessionId}`, true);
        }
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/sessions/${sessionId}`);
    });

    return () => unsubscribe();
  }, [user, db, sessionId]);

  useEffect(() => {
    if (!user || !db) return;

    const q = query(
      collection(db, `users/${user.uid}/sessions/${sessionId}/messages`),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ChatMessage));
      setMessages(msgs);
      // Persist to local store as cache
      saveStoredMessages(sessionId, msgs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/sessions/${sessionId}/messages`);
    });

    return () => unsubscribe();
  }, [user, db, sessionId]);

  // Fetch sessions list
  useEffect(() => {
    if (!user || !db) return;
    const q = query(collection(db, `users/${user.uid}/sessions`), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSessions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/sessions`);
    });
    return () => unsubscribe();
  }, [user, db]);

  const handleCreateSession = async () => {
    if (!user || !db) {
      const newMeta = createStoredSession("New Chat");
      setSessionId(newMeta.id);
      setStoreActiveSessionId(newMeta.id);
      setSessionTitle("New Chat");
      setMessages([]);
      toast.success("New chat created");
      return;
    }
    try {
      const newSession = await addDoc(collection(db, `users/${user.uid}/sessions`), {
        title: "New Chat",
        timestamp: serverTimestamp()
      });
      setSessionId(newSession.id);
      setStoreActiveSessionId(newSession.id);
      toast.success("New chat created");
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/sessions`);
    }
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm('Are you sure you want to delete this chat session?');
      if (!confirmed) return;
    }
    if (!user || !db) {
      const nextId = deleteStoredSession(id);
      if (id === sessionId) {
        setSessionId(nextId);
        setStoreActiveSessionId(nextId);
        const msgs = getStoredMessages(nextId);
        setMessages(msgs);
      }
      toast.success("Session deleted");
      return;
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/sessions`, id));
      if (id === sessionId) {
        setSessionId("global-session");
      }
      toast.success("Session deleted");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/sessions/${id}`);
    }
  };

  const handleRenameSession = async () => {
    if (!newTitle.trim()) return;
    setSessionTitle(newTitle.trim());
    setIsRenaming(false);
    renameStoredSession(sessionId, newTitle.trim());
    if (!user || !db) {
      toast.success("Session renamed");
      return;
    }
    try {
      await updateDoc(doc(db, `users/${user.uid}/sessions/${sessionId}`), {
        title: newTitle.trim()
      });
      toast.success("Session renamed");
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/sessions/${sessionId}`);
    }
  };

  const handleClearChat = async () => {
    if (isClearing) return;
    setIsClearing(true);
    setMessages([]);
    clearStoredMessages(sessionId);
    if (!user || !db) {
      setIsClearDialogOpen(false);
      setIsClearing(false);
      toast.success("Chat history cleared");
      return;
    }
    try {
      const messagesRef = collection(db, `users/${user.uid}/sessions/${sessionId}/messages`);
      const snapshot = await getDocs(messagesRef);
      
      const deletePromises = snapshot.docs.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);
      
      setIsClearDialogOpen(false);
      toast.success("Chat history cleared");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/sessions/${sessionId}/messages`);
    } finally {
      setIsClearing(false);
    }
  };

  const handleMessageListScroll = () => {
    const el = messageListContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // 80-120px threshold; updated strictly in ref without triggering re-renders
    isNearBottomRef.current = distanceFromBottom <= 100;
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior });
    } else if (messageListContainerRef.current) {
      messageListContainerRef.current.scrollTo({
        top: messageListContainerRef.current.scrollHeight,
        behavior
      });
    }
  };

  useEffect(() => {
    if (isNearBottomRef.current) {
      scrollToBottom('smooth');
    }
  }, [messages, streamingContent]);

  useEffect(() => {
    isNearBottomRef.current = true;
    const timer = setTimeout(() => {
      scrollToBottom('auto');
    }, 50);
    return () => clearTimeout(timer);
  }, [sessionId]);

  const handleSend = async () => {
    const messageText = input.trim();
    if ((!messageText && attachments.length === 0) || isLoading || messageText.length > MAX_MESSAGE_LENGTH) return;

    // Stop any ongoing spoken audio immediately on send
    stopSpeaking('User sent new message');

    const currentAttachments = [...attachments];
    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: messageText,
      timestamp: Date.now(),
      attachments: currentAttachments.map(a => a.preview)
    };

    const isFirstUserTurn = !messages.some((m) => m.role === 'user');
    const shouldAutoTitle =
      isFirstUserTurn &&
      messageText &&
      (sessionTitle === 'New Chat' || sessionTitle === 'Neural Chat');
    const derivedTitle = shouldAutoTitle ? deriveChatTitleFromMessage(messageText, 40) : null;
    if (derivedTitle) {
      setSessionTitle(derivedTitle);
    }

    setMessages(prev => {
      const next = [...prev, userMessage];
      saveStoredMessages(sessionId, next);
      return next;
    });
    isNearBottomRef.current = true;
    scrollToBottom('smooth');
    setIsLoading(true);
    setInput('');
    setAttachments([]);

    try {
      // Save user message to Firestore if available
      if (user && db) {
        try {
          await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), userMessage);
          if (derivedTitle) {
            await setDoc(doc(db, `users/${user.uid}/sessions/${sessionId}`), { title: derivedTitle }, { merge: true });
          }
        } catch (error) {
          console.warn("Could not persist message to Firestore:", error);
        }
      }

      // Prepare contents for Chat
      let formattedMessages: { role: string; content: string; attachments?: string[] }[] = [];
      if (isMultiTurn) {
        formattedMessages = messages.map(m => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        }));
      }

      formattedMessages.push({
        role: 'user',
        content: messageText,
        attachments: currentAttachments.map(a => a.preview),
      });

      const persona = PERSONAS.find(p => p.id === selectedPersonaId) || PERSONAS[0];
      const customDirectives = typeof localStorage !== 'undefined' ? localStorage.getItem('sierra_custom_directives') || undefined : undefined;
      const chatVoiceCfg = getChatVoiceConfig(selectedPersonaId as any, companionIdentity);
      const effectiveInstruction = buildSierraSystemInstruction(selectedPersonaId, contentMode, customDirectives, undefined, companionIdentity, chatVoiceCfg.accent, chatVoiceCfg.tone);
      const effectiveChatModel =
        activeProvider === 'openrouter'
          ? resolveEffectiveOpenRouterModel(openRouterSettings, openRouterFreeModels, contentMode)
          : isGeminiLiveModel(selectedModelId)
            ? MODELS.CHAT_FLASH
            : selectedModelId || MODELS.CHAT_FLASH;
      if (isGeminiLiveModel(selectedModelId)) {
        toast.warning(`Live voice models cannot be used in text chat. Sending with ${MODELS.CHAT_FLASH}.`);
        setSelectedModelId(MODELS.CHAT_FLASH);
      }
      setGeminiQuotaExhausted(false);
      let fullContent = "";
      setStreamingContent("");
      setStreamingMetadata(null);
      
      let aiMessageRef: any = null;
      if (user && db) {
        try {
          aiMessageRef = await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), {
            role: 'model',
            content: "",
            timestamp: Date.now(),
            modelName: effectiveChatModel,
            contentMode,
          });
        } catch (error) {
          console.warn("Could not create AI message in Firestore:", error);
        }
      }

      let chunkCount = 0;
      let lastMetadata: any = null;

      await new Promise<void>((resolve, reject) => {
        streamChat(
          {
            messages: formattedMessages,
            systemInstruction: effectiveInstruction,
            provider: activeProvider,
            model: effectiveChatModel,
            contentMode,
            temperature,
            topP,
            topK,
            useSearch,
            useMaps,
            responseSpeed,
          },
          {
            onChunk: (chunkText) => {
              fullContent += chunkText;
              setStreamingContent(fullContent);
              chunkCount++;
              if (chunkCount % 5 === 0 && user && db && aiMessageRef) {
                updateDoc(doc(db, `users/${user.uid}/sessions/${sessionId}/messages`, aiMessageRef.id), {
                  content: fullContent,
                  groundingMetadata: lastMetadata
                }).catch(() => {});
              }
            },
            onMetadata: (metadata) => {
              lastMetadata = metadata;
              setStreamingMetadata(metadata);
              if (metadata?.answeredModel) {
                setLastAnsweredModel(metadata.answeredModel);
              }
              if (metadata?.geminiQuotaExhausted) {
                setGeminiQuotaExhausted(true);
              }
              if (metadata?.ollamaFallbackNotice) {
                toast.warning(metadata.ollamaFallbackNotice, { duration: 6000 });
              }
              if (metadata?.openRouterFallbackNotice) {
                toast.info(metadata.openRouterFallbackNotice, { duration: 5000 });
              }
            },
            onDone: () => {
              if (activeProvider === 'openrouter') {
                setOpenRouterLastError(null);
              }
              resolve();
            },
            onError: (err) => reject(err),
          }
        );
      });

      const actualAnsweredModel = lastMetadata?.answeredModel || effectiveChatModel;
      setLastAnsweredModel(actualAnsweredModel);

      // Update state immediately with completed AI response and the model that actually answered
      const completedAiMessage: ChatMessage = {
        id: aiMessageRef?.id || `ai-${Date.now()}`,
        role: 'model',
        content: fullContent,
        timestamp: Date.now(),
        modelName: actualAnsweredModel,
        groundingMetadata: lastMetadata
      };

      setMessages(prev => {
        const next = prev.some(m => m.id === completedAiMessage.id)
          ? prev.map(m => m.id === completedAiMessage.id ? completedAiMessage : m)
          : [...prev, completedAiMessage];
        // Persist to local chatStore on every change
        saveStoredMessages(sessionId, next);
        return next;
      });

      // Clear streaming state immediately so the final rendered bubble shows without delay
      setStreamingContent("");
      setStreamingMetadata(null);
      setIsLoading(false);

      if (user && db && aiMessageRef) {
        try {
          await updateDoc(doc(db, `users/${user.uid}/sessions/${sessionId}/messages`, aiMessageRef.id), {
            content: fullContent,
            modelName: actualAnsweredModel,
            groundingMetadata: lastMetadata
          });
        } catch (error) {
          console.warn("Could not update message in Firestore:", error);
        }
      }

      // Fire-and-forget speech synthesis (NEVER blocks UI or message rendering)
      if (isChatSpeechEnabled() && fullContent.trim()) {
        try {
          speakTextChatReply(fullContent).catch((ttsErr) => {
            console.warn("Non-fatal text chat speech error:", ttsErr);
          });
        } catch (ttsErr) {
          console.warn("Could not initiate spoken reply:", ttsErr);
        }
      }
    } catch (error: any) {
      console.error("Chat error:", error);
      const rawErrMsg = error?.message || String(error || "Failed to get AI response");
      const isGemini429 =
        activeProvider === 'gemini' && isGeminiQuotaExhaustedError(rawErrMsg);
      const errMsg =
        activeProvider === 'ollama' && isOllamaUnreachableFetchError(error)
          ? formatOllamaConnectionError(error)
          : isGemini429 && !rawErrMsg.toLowerCase().includes('gemini quota exhausted')
            ? `${GEMINI_QUOTA_EXHAUSTED_MESSAGE}: ${rawErrMsg}`
            : rawErrMsg;
      const errModel = getEffectiveTextModel(selectedModelId);
      logQuotaOrRateLimitError('Chat', errModel, errMsg);
      addDebugLog('Chat:Error', `[Chat] Provider=${activeProvider} Model=${errModel} Error: ${errMsg}`);
      if (isGemini429) {
        setGeminiQuotaExhausted(true);
      }
      if (activeProvider === 'openrouter') {
        setOpenRouterLastError(errMsg);
      }
      toast.error(errMsg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div 
        className="flex h-full min-h-0 w-full overflow-hidden relative"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <AnimatePresence>
          {isDragging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-purple-600/10 backdrop-blur-sm border-2 border-dashed border-purple-500 flex items-center justify-center pointer-events-none"
            >
              <div className="bg-zinc-900 p-8 rounded-3xl border border-purple-500/30 shadow-2xl flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-purple-600/20 flex items-center justify-center">
                  <Paperclip className="w-8 h-8 text-purple-400" />
                </div>
                <div className="text-center">
                  <h3 className="text-xl font-bold text-white">Drop files here</h3>
                  <p className="text-zinc-400 text-sm mt-1">
                    {Object.values(SUPPORTED_TYPES).join(' • ')}
                  </p>
                  <p className="text-zinc-500 text-[10px] mt-2 uppercase tracking-widest font-bold">
                    Max 20MB per file
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Mobile Drawer Backdrop */}
        {isSidebarOpen && (
          <div 
            className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* Sessions Sidebar / Drawer */}
        <AnimatePresence mode="wait">
          {isSidebarOpen && (
            <motion.aside
              initial={{ x: -280, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -280, opacity: 0 }}
              transition={{ type: "spring", bounce: 0.1, duration: 0.25 }}
              className={cn(
                "bg-zinc-950 border-r border-zinc-800 flex flex-col h-full overflow-hidden z-50",
                "fixed md:relative inset-y-0 left-0 w-72 max-w-[85vw] md:w-[260px] md:translate-x-0 shadow-2xl md:shadow-none shrink-0"
              )}
            >
              <div
                className="px-4 pb-4 border-b border-zinc-800 flex items-center justify-between"
                style={{ paddingTop: 'max(24px, env(safe-area-inset-top))' }}
              >
                <Button 
                  onClick={handleCreateSession}
                  className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 rounded-xl gap-2 h-10 shadow-sm mr-2"
                >
                  <Plus className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase tracking-widest">New Chat</span>
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="md:hidden h-8 w-8 text-zinc-400 hover:text-white"
                  onClick={() => setIsSidebarOpen(false)}
                  aria-label="Close chat picker"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-3 space-y-1">
                  <h3 className="px-3 mb-2 text-[10px] font-bold text-zinc-500 uppercase tracking-[0.2em] flex items-center gap-2">
                    <History className="w-3 h-3" />
                    Recent Sessions
                  </h3>
                  {sessions.map((s) => (
                    <motion.div
                      key={s.id}
                      layout
                      onClick={() => {
                        setSessionId(s.id);
                        if (typeof window !== 'undefined' && window.innerWidth < 768) {
                          setIsSidebarOpen(false);
                        }
                      }}
                      className={cn(
                        "group relative flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all duration-200",
                        sessionId === s.id ? "text-white" : "text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200"
                      )}
                    >
                      {sessionId === s.id && (
                        <motion.div
                          layoutId="active-session-bg"
                          className="absolute inset-0 bg-zinc-800 rounded-xl -z-10 border border-zinc-700/50 shadow-inner"
                          transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                        />
                      )}
                      {sessionId === s.id && (
                        <motion.div
                          layoutId="active-session-indicator"
                          className="absolute left-0 top-3 bottom-3 w-1 bg-purple-500 rounded-full"
                          transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                        />
                      )}
                      
                      <div className="flex items-center gap-3 min-w-0 relative z-10 flex-1">
                        <MessageSquare className={cn(
                          "w-4 h-4 shrink-0 transition-colors",
                          sessionId === s.id ? "text-purple-400" : "text-zinc-500 group-hover:text-zinc-400"
                        )} />
                        <span className="text-sm truncate font-medium">{s.title}</span>
                      </div>
                      
                      <div className="relative z-10 shrink-0">
                        <Button 
                          size="icon" 
                          variant="ghost" 
                          className="h-6 w-6 opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition-all hover:bg-red-500/10"
                          onClick={(e) => handleDeleteSession(s.id, e)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </ScrollArea>
            </motion.aside>
          )}
        </AnimatePresence>

      <div className="flex flex-col h-full min-h-0 flex-1 min-w-0 bg-zinc-950 relative overflow-hidden">
        <header className="px-3 py-2 border-b border-zinc-800 flex flex-col gap-2 bg-zinc-950/90 backdrop-blur-md sticky top-0 z-20 shrink-0">
          {/* Row 1: Sidebar button, Chat Title with Rename Pencil, and single Overflow/Settings menu (Params & Providers) */}
          <div className="flex items-center justify-between gap-2 w-full min-w-0">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <Button 
                size="icon" 
                variant="ghost" 
                className="h-8 w-8 text-zinc-400 hover:text-white shrink-0" 
                onClick={toggleSidebar}
                title="Open Chats Drawer"
              >
                <Sidebar className="w-4 h-4" />
              </Button>

              {isRenaming ? (
                <div className="flex items-center gap-1 flex-1 max-w-xs min-w-0">
                  <Input 
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleRenameSession()}
                    className="h-7 bg-zinc-900 border-zinc-700 text-xs px-2"
                    autoFocus
                  />
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-green-400 shrink-0" onClick={handleRenameSession}>
                    <Check className="w-3.5 h-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-red-400 shrink-0" onClick={() => setIsRenaming(false)}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    className="flex items-center gap-1 text-sm font-semibold truncate hover:text-purple-300 transition-colors text-left min-w-0"
                    title="Switch chat session"
                  >
                    <span className="truncate max-w-[180px] sm:max-w-[280px]">{sessionTitle}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  </button>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-zinc-500 hover:text-zinc-300 shrink-0"
                    onClick={() => {
                      setNewTitle(sessionTitle);
                      setIsRenaming(true);
                    }}
                    title="Rename Chat"
                  >
                    <Edit2 className="w-3 h-3" />
                  </Button>
                </div>
              )}
            </div>

            {/* Single Overflow / Settings Menu holding Params & Providers */}
            <div className="relative shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsTopMenuOpen((prev) => !prev)}
                className={cn(
                  "h-8 px-2.5 text-xs gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800",
                  (isParamsOpen || isTopMenuOpen) ? "text-purple-300 border-purple-500/40" : "text-zinc-300"
                )}
                title="Model Parameters & AI Providers"
              >
                <Settings className="w-3.5 h-3.5 text-purple-400" />
                <span>Options</span>
                <ChevronDown className="w-3 h-3 text-zinc-500" />
              </Button>

              {isTopMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsTopMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-zinc-900 border border-zinc-800 shadow-2xl py-1.5 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setIsTopMenuOpen(false);
                        setIsParamsOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Settings className="w-3.5 h-3.5 text-purple-400" />
                        <span>Params</span>
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono uppercase">{responseSpeed}</span>
                    </button>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsTopMenuOpen(false);
                          onOpenSettings('chat');
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Open full settings</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Row 2: Quick Toggles + Answered Model Label + Open Full Settings Link */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1 pt-0.5 w-full text-xs relative z-30 pointer-events-auto">
            {/* Compact Chat Provider Selector */}
            <select
              data-testid="chat-provider-select"
              value={activeProvider}
              onChange={(e) => {
                const nextProv = e.target.value as ProviderId;
                setActiveChatProvider(nextProv);
                setOpenRouterLastError(null);
                setGeminiQuotaExhausted(false);
              }}
              aria-label="Chat AI Provider"
              className="h-7 bg-zinc-900 border border-zinc-700/80 text-[10px] font-bold text-zinc-200 px-1.5 rounded-lg shrink-0 hover:border-zinc-500 transition-colors cursor-pointer"
            >
              {(Object.keys(PROVIDER_METADATA) as ProviderId[]).map((pid) => (
                <option key={pid} value={pid}>
                  {PROVIDER_METADATA[pid].name.split(' ')[0]}
                </option>
              ))}
            </select>

            {/* Model Picker */}
            <Select value={selectedModelId} onValueChange={handleModelChange}>
              <SelectTrigger className="h-7 bg-zinc-900 border-zinc-700/80 text-[10px] font-bold text-zinc-200 tracking-wider w-fit max-w-[165px] px-2 rounded-lg shrink-0 shadow-sm hover:border-zinc-500 transition-colors">
                <div className="flex items-center gap-1.5 truncate">
                  <span className={cn(
                    "w-1.5 h-1.5 rounded-full shrink-0",
                    activeProvider === 'gemini' ? "bg-purple-400 animate-pulse" :
                    activeProvider === 'openrouter' ? "bg-rose-400" :
                    activeProvider === 'openai' ? "bg-emerald-400" :
                    activeProvider === 'anthropic' ? "bg-amber-400" :
                    activeProvider === 'custom' ? "bg-blue-400" : "bg-cyan-400"
                  )} />
                  <span className="text-[9px] font-extrabold uppercase text-zinc-400 tracking-wider shrink-0">
                    {activeProviderMeta?.name ? activeProviderMeta.name.split(' ')[0] : activeProvider}:
                  </span>
                  <span className="truncate">
                    {availableChatModels.find(m => m.id === selectedModelId)?.name?.split('(')[0]?.trim() || selectedModelId}
                  </span>
                </div>
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-h-80">
                <div className="px-2 py-1 text-[9px] font-bold text-zinc-400 uppercase tracking-wider border-b border-zinc-800/60 mb-1">
                  {activeProviderMeta?.name || activeProvider} Models
                </div>
                {availableChatModels.map(m => (
                  <SelectItem key={m.id} value={m.id} className="text-xs">
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Small label showing the model that actually answered */}
            <span
              data-testid="chat-answered-model-label"
              className="h-7 px-2 rounded-lg bg-zinc-900/80 border border-zinc-800 text-[10px] font-mono text-zinc-400 flex items-center gap-1 shrink-0"
              title="Model that actually answered the latest turn"
            >
              <span>Answered:</span>
              <span className="text-purple-300 font-semibold truncate max-w-[140px]">
                {lastAnsweredModel || selectedModelId}
              </span>
            </span>

            {/* OpenRouter Free Toggle (disabled/hidden auto-pick in mature mode) + One-Tap Paid Default Fallback */}
            {activeProvider === 'openrouter' && (
              <div className="flex flex-wrap items-center gap-1 shrink-0">
                <label
                  className={cn(
                    "flex items-center gap-1 px-1.5 h-7 rounded-lg bg-zinc-900 border border-zinc-800 text-[10px] cursor-pointer",
                    contentMode === 'mature' ? "text-zinc-500 opacity-60 cursor-not-allowed" : "text-zinc-300"
                  )}
                  title={
                    contentMode === 'mature'
                      ? 'Auto-pick free model is disabled in 18+ Mature mode (free models may refuse adult content)'
                      : 'Try free model first'
                  }
                >
                  <input
                    data-testid="chat-openrouter-try-free"
                    type="checkbox"
                    disabled={contentMode === 'mature'}
                    checked={contentMode !== 'mature' && openRouterSettings.tryFreeFirst}
                    onChange={(e) => {
                      const next = saveOpenRouterModelSettings({ tryFreeFirst: e.target.checked });
                      setOpenRouterSettings(next);
                    }}
                    className="rounded border-zinc-700"
                  />
                  <span>Try free first</span>
                </label>
                {openRouterLastError && (
                  <button
                    type="button"
                    data-testid="chat-openrouter-fallback-paid"
                    onClick={() => {
                      const fallbackModel = fallbackToOpenRouterPaidDefault(openRouterLastError);
                      setOpenRouterSettings(getOpenRouterModelSettings());
                      setSelectedModelId(fallbackModel);
                      setActiveProviderModel(fallbackModel);
                      setOpenRouterLastError(null);
                      toast.success(`Switched to default paid model: ${fallbackModel}`);
                    }}
                    className="h-7 px-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-semibold hover:bg-amber-500/30 transition-colors"
                  >
                    Use Paid Default (Dolphin 24B)
                  </button>
                )}
              </div>
            )}

            {/* Content-Mode Chip */}
            <div className="flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 shrink-0">
              <button
                type="button"
                onClick={() => {
                  addDebugLog('ChatSelector:Tap', '[ChatSelector:Tap] Content mode button tapped -> sfw');
                  handleContentModeChange('sfw');
                }}
                className={cn(
                  "px-2 py-0.5 text-[10px] font-semibold rounded transition-all flex items-center gap-1 cursor-pointer touch-manipulation",
                  contentMode === 'sfw'
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-zinc-200"
                )}
                title="SFW Mode: Everyday conversational companionship"
              >
                <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                <span>SFW</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  addDebugLog('ChatSelector:Tap', '[ChatSelector:Tap] Content mode button tapped -> mature');
                  handleContentModeChange('mature');
                }}
                className={cn(
                  "px-2 py-0.5 text-[10px] font-semibold rounded transition-all flex items-center gap-1 cursor-pointer touch-manipulation",
                  contentMode === 'mature'
                    ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                    : "text-zinc-400 hover:text-zinc-200"
                )}
                title="Mature 18+ Mode: Adult conversations, romance, intimacy & consensual roleplay"
              >
                <Flame className="w-2.5 h-2.5 text-rose-400" />
                <span>18+</span>
              </button>
            </div>

            {/* Persona Chip */}
            <button
              type="button"
              data-testid="chat-control-persona"
              onClick={(e) => {
                e.stopPropagation();
                setIsTopMenuOpen(false);
                const msg = `[ChatSelector:Tap] Persona selector tapped (identity=${companionIdentity}, persona=${selectedPersonaId})`;
                addDebugLog('ChatSelector:Tap', msg);
                console.log(msg);
                setIsPersonaModalOpen(true);
              }}
              className="h-7 px-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 active:scale-95 text-[11px] text-zinc-200 flex items-center gap-1 shrink-0 cursor-pointer pointer-events-auto touch-manipulation relative z-30"
              title="Manage Companion Identity & Persona"
            >
              <span>{IDENTITIES[companionIdentity]?.avatar || '👩'}</span>
              <span className="font-semibold text-indigo-300">{IDENTITIES[companionIdentity]?.name || 'Sierra'}</span>
              <span className="text-zinc-400 text-[10px]">({UNIFIED_PERSONAS[selectedPersonaId as PersonaId]?.name || selectedPersonaId})</span>
            </button>

            {/* Chat Voice / Accent / Tone Chip */}
            <button
              type="button"
              data-testid="chat-control-voice"
              onClick={(e) => {
                e.stopPropagation();
                setIsTopMenuOpen(false);
                const msg = `[ChatSelector:Tap] Voice/Accent/Tone selector tapped (voice=${chatVoiceId}, accent=${chatAccent}, tone=${chatTone})`;
                addDebugLog('ChatSelector:Tap', msg);
                console.log(msg);
                setIsChatVoiceModalOpen(true);
              }}
              className="h-7 px-2 rounded-lg bg-zinc-900 border border-indigo-500/30 hover:border-indigo-500/60 active:scale-95 text-[11px] text-indigo-300 flex items-center gap-1 shrink-0 cursor-pointer pointer-events-auto touch-manipulation relative z-30"
              title="Configure Text Chat Voice, Accent & Tone"
            >
              <Volume2 className="w-3 h-3 text-indigo-400" />
              <span>
                Voice: {OPEN_VOICE_POOL.find(v => v.id === chatVoiceId)?.name || chatVoiceId}
                {chatAccent && chatAccent !== 'Default' ? ` • ${chatAccent}` : ''}
                {chatTone && chatTone !== 'Default' ? ` • ${chatTone}` : ''}
              </span>
            </button>

            {/* TTS Chip */}
            <button
              type="button"
              data-testid="chat-control-tts"
              onClick={(e) => {
                e.stopPropagation();
                const next = !isChatSpeechActive;
                addDebugLog('ChatSelector:Tap', `[ChatSelector:Tap] TTS toggle tapped -> ${next ? 'ON' : 'MUTED'}`);
                setIsChatSpeechActive(next);
                setChatSpeechEnabled(next);
                if (!next) {
                  stopSpeaking('User muted TTS chip');
                }
                toast.success(next ? "Voice enabled" : "Voice muted");
              }}
              className={cn(
                "px-2 h-7 rounded-lg border text-[10px] flex items-center gap-1 shrink-0",
                isChatSpeechActive ? "text-indigo-400 bg-indigo-500/10 border-indigo-500/30" : "text-zinc-400 border-zinc-800"
              )}
              title="Automatically speak assistant replies aloud in Text Chat"
            >
              {isChatSpeechActive ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{isChatSpeechActive ? "TTS On" : "TTS Off"}</span>
            </button>

            {/* Search Grounding Chip */}
            <div
              className="flex items-center gap-1.5 px-2 h-7 rounded-lg bg-zinc-900/60 border border-zinc-800 shrink-0"
              title="Grounds replies with live Google Search web results (Gemini models)"
            >
              <Search className={cn("w-3 h-3", useSearch ? "text-blue-400" : "text-zinc-500")} />
              <span className="text-[10px] text-zinc-300 font-medium">Search</span>
              <Switch size="sm" checked={useSearch} onCheckedChange={setUseSearch} className="scale-75 data-checked:bg-blue-500" />
            </div>

            {/* Maps Grounding Chip (Chat Places lookup, separate from open_maps device tool) */}
            {doesModelSupportMapsGrounding(selectedModelId, activeProvider) ? (
              <div
                data-testid="chat-maps-grounding-toggle"
                className="flex items-center gap-1.5 px-2 h-7 rounded-lg bg-zinc-900/60 border border-zinc-800 shrink-0"
                title="Look up places in chat answers with Google Maps grounding. Separate from the open_maps device tool, which works regardless of this toggle."
              >
                <MapPin className={cn("w-3 h-3", useMaps ? "text-green-400" : "text-zinc-500")} />
                <span className="text-[10px] text-zinc-300 font-medium">Maps (Chat Places)</span>
                <Switch size="sm" checked={useMaps} onCheckedChange={setUseMaps} className="scale-75 data-checked:bg-green-500" />
              </div>
            ) : (
              <div
                data-testid="chat-maps-grounding-unsupported"
                className="flex items-center gap-1.5 px-2 h-7 rounded-lg bg-zinc-900/40 border border-zinc-800/60 shrink-0 text-[10px] text-zinc-500"
                title="The selected model does not support Google Maps chat-answer grounding. The open_maps device tool still works regardless."
              >
                <MapPin className="w-3 h-3 text-zinc-600" />
                <span>Maps Places N/A for model (open_maps tool works)</span>
              </div>
            )}

            {/* Conversation Context Chip (formerly Single/Multi) */}
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => setIsMultiTurn(!isMultiTurn)}
              className={cn(
                "h-7 px-2 text-[10px] font-medium shrink-0 gap-1 rounded-lg border",
                isMultiTurn
                  ? "text-purple-300 bg-purple-500/10 border-purple-500/30"
                  : "text-zinc-400 bg-zinc-900/60 border-zinc-800"
              )}
              title="Full Context sends earlier messages in this chat; 1-Turn sends only your latest message statelessly"
            >
              {isMultiTurn ? <MessagesSquare className="w-3 h-3" /> : <MessageSquare className="w-3 h-3" />}
              <span>{isMultiTurn ? "Context: Full" : "Context: 1-Turn"}</span>
            </Button>

            {/* Clear Chat Chip */}
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => setIsClearDialogOpen(true)}
              className="h-7 px-2 text-[10px] font-medium text-zinc-400 hover:text-red-400 shrink-0 gap-1 rounded-lg border border-zinc-800 bg-zinc-900/60"
              title="Clear all messages in the current chat session"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </Button>

            {/* Open Full Settings Link */}
            {onOpenSettings && (
              <button
                type="button"
                data-testid="chat-open-full-settings"
                onClick={() => onOpenSettings('chat')}
                className="h-7 px-2 rounded-lg bg-zinc-900/80 border border-purple-500/30 text-[10px] font-semibold text-purple-300 hover:bg-purple-500/15 transition-colors flex items-center gap-1 shrink-0"
              >
                <Settings className="w-3 h-3" />
                <span>Open full settings</span>
              </button>
            )}
          </div>

          {/* Gemini 429 Quota Exhausted Banner with One-Tap Switch to OpenRouter */}
          {geminiQuotaExhausted && (
            <div
              data-testid="chat-gemini-quota-banner"
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs"
            >
              <span className="font-semibold">{GEMINI_QUOTA_EXHAUSTED_MESSAGE}</span>
              <button
                type="button"
                data-testid="chat-gemini-429-switch-openrouter"
                onClick={() => {
                  setActiveChatProvider('openrouter');
                  setGeminiQuotaExhausted(false);
                  toast.success('Switched Chat provider to OpenRouter');
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/50 text-amber-100 text-[11px] font-bold transition-colors"
              >
                Switch to OpenRouter
              </button>
            </div>
          )}
        </header>

      {/* Params Modal / Bottom Sheet (Collapsed by default, never pushes chat area) */}
      <AnimatePresence>
        {isParamsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setIsParamsOpen(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85dvh] flex flex-col"
            >
              <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/95">
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-purple-400" />
                  <h3 className="text-sm font-semibold text-zinc-100">Model Generation Parameters</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsParamsOpen(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                  aria-label="Close parameters"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-5 overflow-y-auto">
                {/* Response Speed Selector (Shown only when the selected model supports thinking/reasoning control) */}
                {doesModelSupportResponseSpeed(selectedModelId, activeProvider) && (
                  <div className="space-y-2 pb-4 border-b border-zinc-800">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                        Response speed
                      </label>
                      <span className="text-[11px] font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded capitalize">
                        {responseSpeed}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Controls how fast the model answers: Low is fastest (minimal thinking), Medium is balanced, High uses maximum reasoning depth.
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {(['low', 'medium', 'high'] as ResponseSpeedLevel[]).map((lvl) => {
                        const active = responseSpeed === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => handleResponseSpeedChange(lvl)}
                            className={cn(
                              "py-2 px-3 rounded-xl border text-xs font-semibold capitalize transition flex flex-col items-center gap-0.5",
                              active
                                ? "bg-indigo-600/25 border-indigo-500 text-white shadow-sm"
                                : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                            )}
                          >
                            <span>{lvl}</span>
                            <span className="text-[9px] font-normal opacity-75">
                              {lvl === 'low' ? 'Fastest' : lvl === 'medium' ? 'Balanced' : 'Deep Thinking'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Temperature
                    </label>
                    <span className="text-xs font-mono text-purple-400 bg-purple-400/10 px-2 py-0.5 rounded">{temperature.toFixed(2)}</span>
                  </div>
                  <Slider 
                    value={[temperature]} 
                    onValueChange={(v) => setTemperature(v[0])} 
                    min={0} 
                    max={2} 
                    step={0.01} 
                  />
                  <p className="text-[10px] text-zinc-500">
                    Controls randomness. Higher values make output more creative; lower values make it more focused.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Top P
                    </label>
                    <span className="text-xs font-mono text-blue-400 bg-blue-400/10 px-2 py-0.5 rounded">{topP.toFixed(2)}</span>
                  </div>
                  <Slider 
                    value={[topP]} 
                    onValueChange={(v) => setTopP(v[0])} 
                    min={0} 
                    max={1} 
                    step={0.01} 
                  />
                  <p className="text-[10px] text-zinc-500">
                    Nucleus sampling. Only considers tokens whose cumulative probability exceeds P.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Top K
                    </label>
                    <span className="text-xs font-mono text-green-400 bg-green-400/10 px-2 py-0.5 rounded">{topK}</span>
                  </div>
                  <Slider 
                    value={[topK]} 
                    onValueChange={(v) => setTopK(v[0])} 
                    min={1} 
                    max={100} 
                    step={1} 
                  />
                  <p className="text-[10px] text-zinc-500">
                    Limits the model to the top K most likely tokens at each step.
                  </p>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-zinc-800 bg-zinc-900/95 flex justify-end">
                <Button
                  size="sm"
                  onClick={() => setIsParamsOpen(false)}
                  className="bg-purple-600 hover:bg-purple-500 text-white text-xs rounded-xl px-5"
                >
                  Close
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div 
        ref={messageListContainerRef}
        onScroll={handleMessageListScroll}
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        className="flex-1 min-h-0 overflow-y-auto p-4 select-text overscroll-contain"
      >
        <div className="space-y-6 pb-20">
          {messages.length === 0 && !isLoading && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-6 py-12">
              <div className="space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-zinc-900 flex items-center justify-center border border-zinc-800 mx-auto shadow-2xl">
                  <Sparkles className="w-8 h-8 text-purple-400" />
                </div>
                <div>
                  <h3 className="text-2xl font-bold tracking-tight">Welcome to OmniAgent</h3>
                  <p className="text-sm text-zinc-500 max-w-xs mx-auto mt-2">
                    The most powerful AI collective ever built. How can I assist your brilliance today?
                  </p>
                </div>
              </div>
            </div>
          )}
          
          <AnimatePresence initial={false}>
            {messages.filter(m => !(isLoading && streamingContent && m.role === 'model' && m.content === "")).map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  "flex gap-4 max-w-[85%]",
                  msg.role === 'user' ? "ml-auto flex-row-reverse" : ""
                )}
              >
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-transform hover:scale-110 duration-300",
                  msg.role === 'user' ? "bg-zinc-800 border-zinc-700 shadow-lg" : "bg-purple-600/20 border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.2)]"
                )}>
                  {msg.role === 'user' ? <User className="w-5 h-5 text-zinc-300" /> : <Bot className="w-5 h-5 text-purple-400" />}
                </div>
                <div className="flex flex-col gap-1 flex-1 min-w-0">
                  <div className={cn(
                    "flex items-center gap-2 px-1",
                    msg.role === 'user' ? "flex-row-reverse" : ""
                  )}>
                    <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                      {msg.role === 'user' ? 'You' : 'OmniAgent'}
                    </span>
                    <span className="text-[10px] text-zinc-600">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className={cn(
                    "space-y-2 p-5 rounded-2xl relative group/msg",
                    msg.role === 'user' ? "bg-zinc-800 text-zinc-100" : "bg-zinc-900 border border-zinc-800/50 shadow-xl"
                  )}>
                    {msg.videoUrl && (
                      <div className="mb-4 rounded-xl overflow-hidden border border-zinc-800 bg-black">
                        <video src={msg.videoUrl} controls className="w-full h-auto" />
                      </div>
                    )}
                    {msg.role === 'model' && msg.modelName && (
                    <div className="flex items-center gap-2 mb-3">
                      <div
                        data-testid="chat-bubble-answered-model"
                        className="px-2 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-[9px] font-bold text-purple-400 uppercase tracking-widest"
                      >
                        Answered by: {msg.modelName}
                      </div>
                      <div className="h-px flex-1 bg-zinc-800/50" />
                    </div>
                  )}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {msg.attachments.map((att, i) => {
                        const isImage = att.startsWith('data:image');
                        const isVideo = att.startsWith('data:video');
                        const isAudio = att.startsWith('data:audio');
                        const isPDF = att.startsWith('data:application/pdf');

                        return (
                          <div key={i} className="relative group rounded-lg overflow-hidden border border-zinc-700 max-w-[200px] bg-zinc-950">
                            {isImage ? (
                              <img src={att} alt="Attachment" className="w-full h-auto max-h-40 object-cover" />
                            ) : isVideo ? (
                              <video src={att} className="w-full h-auto max-h-40" controls />
                            ) : isAudio ? (
                              <div className="p-2 min-w-[150px]">
                                <audio src={att} className="w-full h-8" controls />
                              </div>
                            ) : (
                              <div className="p-3 bg-zinc-900 flex items-center gap-2">
                                {isPDF ? <FileIcon className="w-4 h-4 text-red-400" /> : <FileIcon className="w-4 h-4 text-zinc-400" />}
                                <span className="text-xs text-zinc-300 truncate">
                                  {isPDF ? 'PDF Document' : 'Text File'}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="prose prose-invert max-w-none text-sm leading-relaxed prose-p:leading-relaxed prose-pre:p-0 prose-headings:tracking-tight prose-a:text-purple-400 prose-strong:text-zinc-100">
                    <ReactMarkdown
                      components={{
                        h1: ({ children }) => <h1 className="text-xl font-bold mt-8 mb-4 text-white tracking-tight border-b border-zinc-800 pb-2">{children}</h1>,
                        h2: ({ children }) => <h2 className="text-lg font-bold mt-6 mb-3 text-zinc-100 tracking-tight">{children}</h2>,
                        h3: ({ children }) => <h3 className="text-base font-bold mt-5 mb-2 text-zinc-200 tracking-tight">{children}</h3>,
                        p: ({ children }) => <p className="mb-4 text-zinc-300 leading-relaxed last:mb-0">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-2 text-zinc-300 marker:text-purple-500/50">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-2 text-zinc-300 marker:text-purple-500/50">{children}</ol>,
                        li: ({ children }) => <li className="pl-1 leading-relaxed">{children}</li>,
                        hr: () => <hr className="my-8 border-zinc-800" />,
                        a: ({ href, children }) => (
                          <a 
                            href={href} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="text-purple-400 hover:text-purple-300 underline underline-offset-4 decoration-purple-500/30 transition-colors"
                          >
                            {children}
                          </a>
                        ),
                        strong: ({ children }) => <strong className="font-bold text-zinc-100">{children}</strong>,
                        em: ({ children }) => <em className="italic text-zinc-400">{children}</em>,
                        table: ({ children }) => (
                          <div className="my-6 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/50">
                            <table className="w-full text-left border-collapse">
                              {children}
                            </table>
                          </div>
                        ),
                        thead: ({ children }) => <thead className="bg-zinc-900/50 border-b border-zinc-800">{children}</thead>,
                        th: ({ children }) => <th className="px-4 py-3 text-xs font-bold text-zinc-400 uppercase tracking-widest">{children}</th>,
                        td: ({ children }) => <td className="px-4 py-3 text-sm text-zinc-300 border-t border-zinc-800/50">{children}</td>,
                        blockquote: ({ children }) => (
                          <blockquote className="border-l-4 border-purple-500/30 pl-6 py-2 my-6 italic text-zinc-400 bg-purple-500/5 rounded-r-xl relative overflow-hidden">
                            <div className="absolute top-0 left-0 w-1 h-full bg-purple-500/20" />
                            {children}
                          </blockquote>
                        ),
                        code(props) {
                          const { children, className, node, ...rest } = props;
                          const match = /language-(\w+)/.exec(className || '');
                          const codeContent = String(children).replace(/\n$/, '');
                          
                          return match ? (
                            <div className="relative group my-6">
                              <div className="flex items-center justify-between px-4 py-2 bg-zinc-950 border-x border-t border-zinc-800 rounded-t-xl">
                                <div className="flex items-center gap-2">
                                  <div className="flex gap-1">
                                    <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                    <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                    <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                  </div>
                                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest ml-2">{match[1]}</span>
                                </div>
                                <CopyButton text={codeContent} />
                              </div>
                              <SyntaxHighlighter
                                PreTag="div"
                                language={match[1]}
                                style={vscDarkPlus}
                                customStyle={{
                                  margin: 0,
                                  borderRadius: '0 0 0.75rem 0.75rem',
                                  background: '#09090b',
                                  border: '1px solid #27272a',
                                  padding: '1.5rem',
                                  fontSize: '0.85rem',
                                  lineHeight: '1.6'
                                }}
                              >
                                {codeContent}
                              </SyntaxHighlighter>
                            </div>
                          ) : (
                            <code {...rest} className={cn("bg-zinc-800/50 border border-zinc-700/50 px-1.5 py-0.5 rounded text-purple-300 font-mono text-[0.8em]", className)}>
                              {children}
                            </code>
                          );
                        }
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                  
                  <div className="flex items-center justify-between mt-4 pt-4 border-t border-zinc-800/30 opacity-0 group-hover/msg:opacity-100 transition-opacity">
                    <div className="flex items-center gap-2">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-7 px-2 text-[10px] font-bold text-zinc-500 uppercase tracking-widest hover:text-zinc-300 gap-1.5"
                        onClick={() => {
                          navigator.clipboard.writeText(msg.content);
                          toast.success("Message copied to clipboard");
                        }}
                      >
                        <Copy className="w-3 h-3" />
                        Copy Message
                      </Button>
                      <SpeakButton text={msg.content} />
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-7 px-2 text-[10px] font-bold text-zinc-500 uppercase tracking-widest hover:text-blue-400 gap-1.5 transition-colors"
                        onClick={() => openVideoModal(msg.content)}
                        title="Generate Video from this message"
                      >
                        <Video className="w-3 h-3" />
                        Video
                      </Button>
                    </div>
                    {msg.role === 'model' && (
                      <div className="text-[9px] font-medium text-zinc-600 italic">
                        Generated in real-time
                      </div>
                    )}
                  </div>
                  
                  {msg.groundingMetadata && <GroundingMetadata metadata={msg.groundingMetadata} />}
                </div>
              </div>
            </motion.div>
            ))}
          </AnimatePresence>
          
          {isLoading && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex gap-4 max-w-[85%]"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(168,85,247,0.2)]">
                <Bot className="w-5 h-5 text-purple-400 animate-pulse" />
              </div>
              <div className="flex flex-col gap-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 px-1">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">OmniAgent</span>
                  <span className="text-[10px] text-zinc-600 animate-pulse">
                    {streamingContent ? "Responding..." : "Processing..."}
                  </span>
                </div>
                <div className={cn(
                  "space-y-2 p-5 rounded-2xl relative shadow-xl",
                  streamingContent ? "bg-zinc-900 border border-zinc-800/50" : "bg-zinc-900/50 border border-zinc-800/30"
                )}>
                  {!streamingContent ? (
                    <div className="flex items-center gap-3">
                      <div className="flex gap-1">
                        <motion.div 
                          animate={{ scale: [1, 1.2, 1] }} 
                          transition={{ repeat: Infinity, duration: 1, delay: 0 }}
                          className="w-1.5 h-1.5 rounded-full bg-purple-500" 
                        />
                        <motion.div 
                          animate={{ scale: [1, 1.2, 1] }} 
                          transition={{ repeat: Infinity, duration: 1, delay: 0.2 }}
                          className="w-1.5 h-1.5 rounded-full bg-purple-500/60" 
                        />
                        <motion.div 
                          animate={{ scale: [1, 1.2, 1] }} 
                          transition={{ repeat: Infinity, duration: 1, delay: 0.4 }}
                          className="w-1.5 h-1.5 rounded-full bg-purple-500/30" 
                        />
                      </div>
                      <span className="text-sm text-zinc-400 font-medium">Synthesizing response...</span>
                    </div>
                  ) : (
                    <div className="prose prose-invert max-w-none text-sm leading-relaxed prose-p:leading-relaxed prose-pre:p-0 prose-headings:tracking-tight prose-a:text-purple-400 prose-strong:text-zinc-100">
                      <ReactMarkdown
                        components={{
                          h1: ({ children }) => <h1 className="text-xl font-bold mt-8 mb-4 text-white tracking-tight border-b border-zinc-800 pb-2">{children}</h1>,
                          h2: ({ children }) => <h2 className="text-lg font-bold mt-6 mb-3 text-zinc-100 tracking-tight">{children}</h2>,
                          h3: ({ children }) => <h3 className="text-base font-bold mt-5 mb-2 text-zinc-200 tracking-tight">{children}</h3>,
                          p: ({ children }) => <p className="mb-4 text-zinc-300 leading-relaxed last:mb-0">{children}</p>,
                          ul: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-2 text-zinc-300 marker:text-purple-500/50">{children}</ul>,
                          ol: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-2 text-zinc-300 marker:text-purple-500/50">{children}</ol>,
                          li: ({ children }) => <li className="pl-1 leading-relaxed">{children}</li>,
                          code(props) {
                            const { children, className, node, ...rest } = props;
                            const match = /language-(\w+)/.exec(className || '');
                            const codeContent = String(children).replace(/\n$/, '');
                            
                            return match ? (
                              <div className="relative group my-6">
                                <div className="flex items-center justify-between px-4 py-2 bg-zinc-950 border-x border-t border-zinc-800 rounded-t-xl">
                                  <div className="flex items-center gap-2">
                                    <div className="flex gap-1">
                                      <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                      <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                      <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                                    </div>
                                    <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest ml-2">{match[1]}</span>
                                  </div>
                                </div>
                                <SyntaxHighlighter
                                  PreTag="div"
                                  language={match[1]}
                                  style={vscDarkPlus}
                                  customStyle={{
                                    margin: 0,
                                    borderRadius: '0 0 0.75rem 0.75rem',
                                    background: '#09090b',
                                    border: '1px solid #27272a',
                                    padding: '1.5rem',
                                    fontSize: '0.85rem',
                                    lineHeight: '1.6'
                                  }}
                                >
                                  {codeContent}
                                </SyntaxHighlighter>
                              </div>
                            ) : (
                              <code {...rest} className={cn("bg-zinc-800/50 border border-zinc-700/50 px-1.5 py-0.5 rounded text-purple-300 font-mono text-[0.8em]", className)}>
                                {children}
                              </code>
                            );
                          }
                        }}
                      >
                        {streamingContent}
                      </ReactMarkdown>
                      <motion.span 
                        animate={{ opacity: [0, 1, 0] }}
                        transition={{ repeat: Infinity, duration: 0.8 }}
                        className="inline-block w-1.5 h-4 ml-1 bg-purple-500 align-middle"
                      />
                    </div>
                  )}
                </div>
                {streamingMetadata && <GroundingMetadata metadata={streamingMetadata} />}
              </div>
            </motion.div>
          )}
          <div ref={scrollRef} />
        </div>
      </div>

      <div className="p-4 bg-gradient-to-t from-zinc-950 via-zinc-950 to-transparent shrink-0 z-10">
        <div className="relative max-w-4xl mx-auto">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2 p-2 bg-zinc-900/50 border border-zinc-800 rounded-xl">
              {attachments.map((att, i) => {
                const isImage = att.type.startsWith('image/');
                const isVideo = att.type.startsWith('video/');
                const isAudio = att.type.startsWith('audio/');
                const isPDF = att.type === 'application/pdf';

                return (
                  <div key={i} className="relative group w-16 h-16 rounded-lg overflow-hidden border border-zinc-700 shrink-0 bg-zinc-800">
                    {isImage ? (
                      <img src={att.preview} alt="Preview" className="w-full h-full object-cover" />
                    ) : isVideo ? (
                      <div className="w-full h-full flex items-center justify-center">
                        <Video className="w-6 h-6 text-blue-400" />
                      </div>
                    ) : isAudio ? (
                      <div className="w-full h-full flex items-center justify-center">
                        <Mic className="w-6 h-6 text-green-400" />
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        {isPDF ? <FileIcon className="w-6 h-6 text-red-400" /> : <FileIcon className="w-6 h-6 text-zinc-500" />}
                      </div>
                    )}
                    <button 
                      onClick={() => removeAttachment(i)}
                      className="absolute top-0.5 right-0.5 text-red-500 bg-black/50 rounded-full hover:text-red-400 transition-colors z-10"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-[8px] text-white truncate px-1 py-0.5">
                      {att.file.name}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="absolute -top-12 left-0 right-0 flex justify-center gap-2 pointer-events-none">
            <AnimatePresence>
              {input.trim() && (
                <>
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.9 }}
                    className="pointer-events-auto"
                  >
                    <Button
                      onClick={openImageModal}
                      variant="secondary"
                      size="sm"
                      className="h-8 rounded-full bg-zinc-900/80 backdrop-blur-md border border-zinc-800 text-[10px] font-bold uppercase tracking-widest gap-2 hover:bg-zinc-800 hover:border-purple-500/50 transition-all shadow-xl"
                    >
                      <ImageIcon className="w-3 h-3 text-purple-400" />
                      Generate Image
                    </Button>
                  </motion.div>
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.9 }}
                    transition={{ delay: 0.05 }}
                    className="pointer-events-auto"
                  >
                    <Button
                      onClick={openVideoModal}
                      variant="secondary"
                      size="sm"
                      className="h-8 rounded-full bg-zinc-900/80 backdrop-blur-md border border-zinc-800 text-[10px] font-bold uppercase tracking-widest gap-2 hover:bg-zinc-800 hover:border-blue-400/50 transition-all shadow-xl"
                    >
                      <Video className="w-3 h-3 text-blue-400" />
                      Generate Video
                    </Button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-2 shadow-2xl focus-within:border-purple-500/50 transition-all">
            <div className="flex items-end gap-2">
              <div className="flex items-center shrink-0">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileChange} 
                  className="hidden" 
                  multiple
                  accept="image/*,video/*,audio/*,application/pdf,text/*,.csv,.json"
                />
                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={handleFileClick}
                  className="text-zinc-500 hover:text-zinc-300"
                >
                  <Paperclip className="w-5 h-5" />
                </Button>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={toggleListening}
                  className={cn(
                    "transition-all duration-300 relative",
                    isListening ? "text-red-500 bg-red-500/10" : "text-zinc-500 hover:text-zinc-300"
                  )}
                  title={isListening ? "Stop Recording" : "Voice Input"}
                >
                  {isListening && (
                    <motion.div
                      className="absolute inset-0 rounded-full bg-red-500/20"
                      animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                    />
                  )}
                  <motion.div
                    animate={isListening ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                    transition={isListening ? { duration: 1.5, repeat: Infinity } : {}}
                  >
                    {isListening ? <Mic className="w-5 h-5 animate-pulse" /> : <Mic className="w-5 h-5" />}
                  </motion.div>
                </Button>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={isListening ? "Listening to you..." : "Message Sierra..."}
                className="flex-1 bg-transparent border-none focus:ring-0 resize-none py-3 px-2 text-sm max-h-32 min-h-[44px]"
                rows={1}
              />
              {isListening && interimTranscript && (
                <div className="absolute left-12 right-12 bottom-full mb-2 p-3 bg-zinc-900/90 backdrop-blur-xl border border-purple-500/30 rounded-xl shadow-2xl animate-in fade-in slide-in-from-bottom-2">
                  <div className="flex items-center gap-3">
                    <div className="flex gap-1">
                      {[0, 1, 2].map(i => (
                        <motion.div
                          key={i}
                          className="w-1 h-3 bg-purple-500 rounded-full"
                          animate={{ height: [4, 12, 4] }}
                          transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.1 }}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-zinc-300 italic truncate">
                      {interimTranscript}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex flex-col items-center gap-1 mb-1">
                {input.length > 0 && (
                  <span className={cn(
                    "text-[9px] font-bold transition-colors",
                    input.length > MAX_MESSAGE_LENGTH ? "text-red-500" : 
                    input.length > MAX_MESSAGE_LENGTH * 0.9 ? "text-amber-500" : "text-zinc-600"
                  )}>
                    {input.length}/{MAX_MESSAGE_LENGTH}
                  </span>
                )}
                <div className="flex items-center gap-1">
                  {isCurrentlySpeaking && (
                    <Button
                      onClick={() => stopSpeaking('User pressed Stop button')}
                      variant="destructive"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs gap-1.5 shadow-lg shadow-rose-600/30 animate-pulse"
                      title="Stop speaking"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop</span>
                    </Button>
                  )}
                  <Button 
                    onClick={openImageModal}
                    variant="ghost"
                    size="icon"
                    className="text-zinc-500 hover:text-purple-400 transition-colors"
                    title="Generate Image"
                  >
                    <ImageIcon className="w-5 h-5" />
                  </Button>
                  <Button 
                    onClick={openVideoModal}
                    variant="ghost"
                    size="icon"
                    className="text-zinc-500 hover:text-blue-400 transition-colors"
                    title="Generate Video"
                  >
                    <Video className="w-5 h-5" />
                  </Button>
                  <Button 
                    onClick={handleSend}
                    disabled={(!input.trim() && attachments.length === 0) || isLoading || input.length > MAX_MESSAGE_LENGTH}
                    size="icon" 
                    className="bg-purple-600 hover:bg-purple-500 text-white rounded-xl shrink-0 transition-all active:scale-95"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
          <p className="text-[10px] text-center text-zinc-600 mt-3 uppercase tracking-[0.2em]">
            OmniAgent can make mistakes. Verify important info.
          </p>
        </div>
      </div>
    </div>
  </div>

      {/* Image Generation Modal */}
      <Dialog open={isImageModalOpen} onOpenChange={setIsImageModalOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" />
              Neural Image Synthesis
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Generate high-fidelity visual assets using the Creative Engine.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Prompt</label>
              <textarea
                value={imagePrompt}
                onChange={(e) => setImagePrompt(e.target.value)}
                placeholder="Describe the image you want to create..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm focus:ring-2 focus:ring-purple-500/50 transition-all min-h-[100px] resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Model</label>
                <div className="h-10 px-4 flex items-center bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-zinc-300">
                  Imagen 3 Pro (Hyperrealistic)
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Format</label>
                <Select value={imageFormat} onValueChange={setImageFormat}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    <SelectItem value="image/png">PNG</SelectItem>
                    <SelectItem value="image/jpeg">JPEG</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Aspect Ratio</label>
                <Select value={imageAspectRatio} onValueChange={setImageAspectRatio}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    {ASPECT_RATIOS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Quality</label>
                <Select value={imageQuality} onValueChange={setImageQuality}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    {IMAGE_SIZES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Person Generation</label>
              <Select value={imagePersonGeneration} onValueChange={setImagePersonGeneration}>
                <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                  <SelectItem value="ALLOW_ADULT">Allow Adults</SelectItem>
                  <SelectItem value="DONT_ALLOW">Don't Allow</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {generatedImageUrl && (
              <div className="relative group rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl mt-4">
                <img src={generatedImageUrl} alt="Generated" className="w-full h-auto" />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                  <Button variant="secondary" size="sm" className="gap-2" onClick={() => window.open(generatedImageUrl, '_blank')}>
                    <Download className="w-4 h-4" /> Download
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button 
              variant="ghost" 
              onClick={() => setIsImageModalOpen(false)}
              className="text-zinc-400 hover:text-zinc-100"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleGenerateImage}
              disabled={!imagePrompt.trim() || isGeneratingImage}
              className="bg-purple-600 hover:bg-purple-500 text-white rounded-xl gap-2 min-w-[120px]"
            >
              {isGeneratingImage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {isGeneratingImage ? 'Synthesizing...' : 'Generate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Video Generation Modal */}
      <Dialog open={isVideoModalOpen} onOpenChange={setIsVideoModalOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-400" />
              Neural Video Synthesis
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Generate motion sequences using the Temporal Engine.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Prompt</label>
              <textarea
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder="Describe the video you want to create..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm focus:ring-2 focus:ring-blue-500/50 transition-all min-h-[100px] resize-none"
              />
            </div>

            <div className="grid grid-cols-4 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Model</label>
                <div className="h-10 px-4 flex items-center bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-zinc-300">
                  Veo Pro
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Aspect Ratio</label>
                <Select value={videoAspectRatio} onValueChange={setVideoAspectRatio}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    {ASPECT_RATIOS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Resolution</label>
                <Select value={videoResolution} onValueChange={setVideoResolution}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    {VIDEO_RESOLUTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">FPS</label>
                <Select value={videoFps.toString()} onValueChange={(v) => setVideoFps(parseInt(v))}>
                  <SelectTrigger className="bg-zinc-950 border-zinc-800 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                    {VIDEO_FPS.map(f => <SelectItem key={f} value={f.toString()}>{f} FPS</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isGeneratingVideo && videoProgress !== null && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  <span>Synthesizing Video Frames</span>
                  <span>{videoProgress}%</span>
                </div>
                <div className="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                  <div 
                    className="h-full bg-blue-500 transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                    style={{ width: `${videoProgress}%` }}
                  />
                </div>
                <p className="text-[10px] text-zinc-500 italic">
                  The Temporal Engine is processing your request. This typically takes 1-2 minutes.
                </p>
              </div>
            )}

            {generatedVideoUrl && (
              <div className="relative group rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl mt-4">
                <video src={generatedVideoUrl} controls className="w-full h-auto" />
                <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="secondary" size="sm" className="gap-2" onClick={() => window.open(generatedVideoUrl, '_blank')}>
                    <Download className="w-4 h-4" /> Download
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button 
              variant="ghost" 
              onClick={() => setIsVideoModalOpen(false)}
              className="text-zinc-400 hover:text-zinc-100"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleGenerateVideo}
              disabled={!videoPrompt.trim() || isGeneratingVideo}
              className="bg-blue-600 hover:bg-blue-500 text-white rounded-xl gap-2 min-w-[120px]"
            >
              {isGeneratingVideo ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {isGeneratingVideo ? 'Synthesizing...' : 'Generate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clear Chat Confirmation Dialog */}
      <Dialog open={isClearDialogOpen} onOpenChange={setIsClearDialogOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-400">
              <Trash2 className="w-5 h-5" />
              Clear Chat History
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will permanently delete all messages in this session. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button 
              variant="ghost" 
              onClick={() => setIsClearDialogOpen(false)}
              className="text-zinc-400 hover:text-zinc-100"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleClearChat}
              disabled={isClearing}
              className="bg-red-600 hover:bg-red-500 text-white rounded-xl gap-2"
            >
              {isClearing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {isClearing ? 'Clearing...' : 'Clear History'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PERSONA MODAL (Identity, Persona, Content Mode, Custom Directives) */}
      <PersonaVoiceModal
        isOpen={isPersonaModalOpen}
        onClose={() => setIsPersonaModalOpen(false)}
        mode="persona"
        onChanged={(newId, newPId) => {
          setCompanionIdentity(newId);
          setSelectedPersonaId(newPId);
          const updatedChatCfg = getChatVoiceConfig(newPId, newId);
          setChatVoiceId(updatedChatCfg.voiceId);
          setChatAccent(updatedChatCfg.accent || 'Default');
          setChatTone(updatedChatCfg.tone || 'Default');
        }}
      />

      {/* CHAT VOICE MODAL (Independent Text Chat Voice, Provider, Accent & Tone) */}
      <PersonaVoiceModal
        isOpen={isChatVoiceModalOpen}
        onClose={() => setIsChatVoiceModalOpen(false)}
        mode="chat-voice"
        onChanged={(newId, newPId, newVId) => {
          setCompanionIdentity(newId);
          setSelectedPersonaId(newPId);
          const updatedChatCfg = getChatVoiceConfig(newPId, newId);
          setChatVoiceId(newVId || updatedChatCfg.voiceId);
          setChatAccent(updatedChatCfg.accent || 'Default');
          setChatTone(updatedChatCfg.tone || 'Default');
          setIsChatSpeechActive(isChatSpeechEnabled());
        }}
        onChatVoiceConfigChanged={(updatedCfg) => {
          setChatVoiceId(updatedCfg.voiceId);
          setChatAccent(updatedCfg.accent || 'Default');
          setChatTone(updatedCfg.tone || 'Default');
          setIsChatSpeechActive(updatedCfg.enabled);
        }}
      />
    </>
  );
}
