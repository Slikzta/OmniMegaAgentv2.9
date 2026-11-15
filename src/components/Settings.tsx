import React, { useState, useEffect } from 'react';
import { 
  getProvidersConfig, 
  saveProviderConfig, 
  testProviderConnection, 
  ProviderInfo, 
  ProvidersConfigResponse 
} from '../lib/providers';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from './ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { 
  Sparkles, 
  Settings as SettingsIcon, 
  Check, 
  AlertCircle, 
  Loader2, 
  Eye, 
  EyeOff, 
  Zap, 
  Cpu, 
  Smartphone, 
  ShieldCheck, 
  Radio, 
  Layers, 
  ArrowRight, 
  RefreshCw,
  Globe,
  Volume2,
  Flame,
  Heart,
  Lock,
  MessageCircle,
  Key,
  Download,
  Upload,
  Palette,
  Plug,
  Bug,
  Copy,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import Integrations from './Integrations';
import {
  useActiveIdentityAccent,
  ASSISTANT_ACCENT_PRESETS,
  setAccentColorForIdentity,
  resetAssistantAccents,
  notifyIdentityChanged,
} from '../lib/themeStore';
import { useDebugLogs, clearDebugLogs } from '../lib/debugLogStore';
import { formatDebugLogs } from '../lib/debugLogs';
import { 
  CONTENT_MODES, 
  ContentMode, 
  SIERRA_CORE_PERSONA, 
  SIERRA_PERSONAS, 
  getTtsPitch, 
  setTtsPitch, 
  getTtsRate, 
  setTtsRate, 
  resetTtsSlidersToDefault,
  getActiveIdentity, 
  getActivePersonaId, 
  UNIFIED_PERSONAS, 
  IDENTITIES,
  OPEN_VOICE_POOL,
  getLiveVoiceConfig,
  getChatVoiceConfig,
  isChatSpeechEnabled,
  setChatSpeechEnabled,
  migrateVoiceConfigs,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
  normalizeOpenRouterApiKey,
  OPENROUTER_TTS_MODEL,
  getConversationSummaries,
  MAX_CONVERSATION_SUMMARIES,
  isBackgroundLiveEnabled,
  setBackgroundLiveEnabled,
  isWakeWordEnabled,
  setWakeWordEnabled,
  getWakeWordEngineType,
  setWakeWordEngineType,
  getWakeWordSensitivity,
  setWakeWordSensitivity,
  isAssistantModeEnabled,
  setAssistantModeEnabled,
  WakeWordEngineType,
  CompanionIdentity,
  AudioOutputMode,
  getAudioOutputMode,
  setAudioOutputMode,
  ThinkingLevel,
  VALID_THINKING_LEVELS,
  getGeminiThinkingLevel,
  setGeminiThinkingLevel,
  parseThinkingLevel,
  validateThinkingLevel,
  isGeminiLiveExtendedThinkingModel
} from '../lib/persona';
import {
  SierraBackgroundVoice,
  getPicovoiceAccessKey,
  setPicovoiceAccessKey,
  getStoredPpnKeyword,
  saveStoredPpnKeyword,
  startWakeWordListener,
  stopWakeWordListener,
  triggerTestWakeWord,
} from '../lib/backgroundVoiceService';
import { exportLocalBackupData, importLocalBackupData } from '../lib/chatStore';
import { speakTextChatReply, stopSpeaking } from '../lib/ttsService';
import { PersonaVoiceModal } from './PersonaVoiceModal';
import { LocalVoiceSettingsCard } from './LocalVoiceSettingsCard';
import { useContentMode } from '../lib/contentModeStore';
import { 
  PROVIDER_CONTENT_CAPABILITIES, 
  PROVIDER_METADATA, 
  ProviderMeta 
} from '../lib/providers';

export { PROVIDER_METADATA };

import { DEFAULT_LIVE_WEBSOCKET_URL, isGeminiLiveModel } from '../lib/gemini';
import {
  TEXT_MODELS,
  LIVE_MODELS,
  DEFAULT_TEXT_MODEL,
  DEFAULT_LIVE_MODEL,
  getStoredLiveModel,
  setStoredLiveModel,
  getStoredLiveCustomModel,
  setStoredLiveCustomModel,
  getStoredTextCustomModel,
  setStoredTextCustomModel,
  doesModelSupportFunctionCalling,
} from '../config/models';
import {
  DEVICE_CAPABILITIES,
  getDeviceCapabilitiesConfig,
  setDeviceCapabilityEnabled,
  setDirectSmsEnabled,
  setReadMessagesAndCallLogEnabled,
  getDevicePermissionsStatus,
  requestDeviceCapabilityPermission,
  type DevicePermissionsState,
  type DeviceCapabilityId,
} from '../lib/deviceControl';
import {
  EMAIL_TOOL_NAMES,
  EMAIL_PROVIDER_SETUP_GUIDES,
  DEFAULT_GMAIL_OAUTH_CLIENT_ID,
  DEFAULT_GMAIL_REDIRECT_URI,
  deriveGoogleAndroidRedirectUri,
  parseGoogleCredentialsJson,
  startNativeGmailOAuthSignIn,
  getConnectedEmailAccounts,
  saveConnectedEmailAccountsMetadata,
  connectEmailAccountWithKeystore,
  disconnectEmailAccount,
  getEmailToolsEnabledConfig,
  setEmailToolEnabled,
  buildOAuthAuthorizeUrl,
  getSierraEmailPlugin,
  type EmailProviderType,
  type EmailActionName,
} from '../lib/emailTools';
import {
  getLiveVoiceProvider,
  setLiveVoiceProvider,
  type LiveVoiceProviderId,
} from '../lib/localVoiceEngine';
import {
  OPENROUTER_DEFAULT_PAID_MODEL,
  fetchOpenRouterFreeModels,
  getOpenRouterModelSettings,
  saveOpenRouterModelSettings,
  formatOpenRouterFreeModelLabel,
  type OpenRouterModelDescriptor,
  type OpenRouterModelSettings,
} from '../lib/openRouterLive';

export type SettingsSectionId = 'live' | 'chat' | 'persona' | 'keys' | 'appearance' | 'integrations' | 'advanced';

interface SettingsProps {
  onNavigateToChat?: () => void;
  initialSection?: SettingsSectionId;
}

export default function SettingsView({ onNavigateToChat, initialSection = 'keys' }: SettingsProps) {
  const { accentHex, accentRgb, accents } = useActiveIdentityAccent();
  const debugLogs = useDebugLogs();
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [config, setConfig] = useState<ProvidersConfigResponse | null>(null);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('openrouter');
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const [liveProvider, setLiveProviderState] = useState<LiveVoiceProviderId>(() => getLiveVoiceProvider());
  const [openRouterSettings, setOpenRouterSettingsState] = useState<OpenRouterModelSettings>(() => getOpenRouterModelSettings());
  const [openRouterFreeModels, setOpenRouterFreeModels] = useState<OpenRouterModelDescriptor[]>([]);
  const [bargeInSensitivity, setBargeInSensitivity] = useState<'low' | 'medium' | 'high'>(() => {
    return (typeof localStorage !== 'undefined' && (localStorage.getItem('sierra_bargein_sensitivity') as any)) || 'medium';
  });
  const [isLoading, setIsLoading] = useState(true);

  // Sierra Content Mode & Directives State (Shared Store)
  const [contentMode, setContentMode] = useContentMode();
  const [customDirectives, setCustomDirectives] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('sierra_custom_directives')) || '';
  });

  const handleContentModeSelect = (mode: ContentMode) => {
    setContentMode(mode);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sierra_content_mode', mode);
    }
    toast.success(`Sierra content mode set to: ${CONTENT_MODES[mode].name}`);
  };

  const handleSaveCustomDirectives = () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sierra_custom_directives', customDirectives);
    }
    toast.success("Custom companion directives saved successfully!");
  };

  // Local Memory & Backup (JSON Export / Import)
  const [summariesCount, setSummariesCount] = useState<number>(() => getConversationSummaries().length);
  const backupFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleExportBackup = () => {
    try {
      const jsonStr = exportLocalBackupData();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      a.href = url;
      a.download = `sierra-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Local backup exported as JSON file!");
    } catch (err: any) {
      toast.error(`Export failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const result = importLocalBackupData(text);
        setSummariesCount(getConversationSummaries().length);
        if (typeof localStorage !== 'undefined') {
          setCustomDirectives(localStorage.getItem('sierra_custom_directives') || '');
        }
        const configsMsg = result.configsCount ? `, ${result.configsCount} voice/persona configs` : '';
        toast.success(
          `Backup restored (${result.summariesCount} memory summaries, ${result.sessionsCount} chat sessions${configsMsg})!`
        );
      } catch (err: any) {
        toast.error(`Failed to import backup JSON: ${err?.message || 'Invalid file'}`);
      } finally {
        if (backupFileInputRef.current) {
          backupFileInputRef.current.value = '';
        }
      }
    };
    reader.readAsDataURL ? reader.readAsText(file) : reader.readAsText(file);
  };

  // Form fields for currently selected provider
  const [formModel, setFormModel] = useState<string>('');
  const [customModelInput, setCustomModelInput] = useState<string>(() => {
    return getStoredTextCustomModel() || getStoredLiveCustomModel() || '';
  });
  const [liveVoiceModel, setLiveVoiceModelState] = useState<string>(() => getStoredLiveModel());
  const [liveVoiceCustomModel, setLiveVoiceCustomModelState] = useState<string>(() => getStoredLiveCustomModel());
  const [liveVoiceWsUrl, setLiveVoiceWsUrl] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('sierra_live_voice_endpoint')) || DEFAULT_LIVE_WEBSOCKET_URL;
  });
  const [formKey, setFormKey] = useState<string>('');
  const [formUrl, setFormUrl] = useState<string>('');
  const [showKey, setShowKey] = useState<boolean>(false);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(() => getGeminiThinkingLevel());

  // Device Control capabilities & permissions state
  const [deviceCaps, setDeviceCaps] = useState(() => getDeviceCapabilitiesConfig());
  const [devicePerms, setDevicePerms] = useState<DevicePermissionsState>({
    contacts: 'prompt',
    phone: 'prompt',
    sms: 'prompt',
    calendar: 'prompt',
    callScreeningRole: false,
    alarm: 'granted',
  });

  // Email Accounts (Gmail, Outlook, Yahoo) & Email Tools state (non-secret metadata only)
  const [emailAccounts, setEmailAccounts] = useState(() => getConnectedEmailAccounts());
  const [emailToolsEnabled, setEmailToolsEnabledState] = useState(() => getEmailToolsEnabledConfig());
  const [emailFormProvider, setEmailFormProvider] = useState<EmailProviderType>('gmail');
  const [emailFormAddress, setEmailFormAddress] = useState('');
  const [emailFormDisplayName, setEmailFormDisplayName] = useState('');
  const [emailFormClientId, setEmailFormClientId] = useState(DEFAULT_GMAIL_OAUTH_CLIENT_ID);
  const [emailFormRedirectUri, setEmailFormRedirectUri] = useState(DEFAULT_GMAIL_REDIRECT_URI);
  const [emailFormAuthCode, setEmailFormAuthCode] = useState('');
  const [emailFormAccessToken, setEmailFormAccessToken] = useState('');
  const [emailFormRefreshToken, setEmailFormRefreshToken] = useState('');
  const [emailFormYahooAppPassword, setEmailFormYahooAppPassword] = useState('');
  const [showEmailSetupGuides, setShowEmailSetupGuides] = useState(false);
  const googleCredsFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleImportGoogleCredentialsJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = parseGoogleCredentialsJson(text);
        if (!parsed) {
          toast.error('Invalid Google OAuth credentials JSON — missing client_id.');
          return;
        }
        setEmailFormProvider('gmail');
        setEmailFormClientId(parsed.clientId);
        setEmailFormRedirectUri(parsed.redirectUri);
        toast.success(`Imported Google OAuth Client ID (${parsed.clientId.slice(0, 18)}...)`);
      } catch (err: any) {
        toast.error(`Failed to read Google credentials JSON: ${err?.message || 'Invalid file'}`);
      } finally {
        if (googleCredsFileInputRef.current) {
          googleCredsFileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  // Unified OpenRouter API Key (single source of truth for OpenRouter Live, Chat & HeyGen TTS)
  const [openRouterKey, setOpenRouterKey] = useState<string>(() => getOpenRouterApiKey());
  const [showOpenRouterKey, setShowOpenRouterKey] = useState<boolean>(false);

  const handleSaveOpenRouterKey = async () => {
    const cleaned = setOpenRouterApiKey(openRouterKey);
    setOpenRouterKey(cleaned);
    await saveProviderConfig({
      providerId: 'openrouter',
      apiKey: cleaned || undefined,
    });
    await loadConfig(selectedProviderId);
    toast.success(
      cleaned
        ? `OpenRouter API key saved (ending in …${cleaned.slice(-4)})!`
        : 'OpenRouter API key cleared.'
    );
  };

  // Persona, Live Voice, and Text Chat Voice (TTS) controls state
  const [ttsPitch, setTtsPitchState] = useState<number>(() => getTtsPitch());
  const [ttsRate, setTtsRateState] = useState<number>(() => getTtsRate());
  const [chatSpeechEnabled, setChatSpeechEnabledState] = useState<boolean>(() => isChatSpeechEnabled());
  const [activeModalMode, setActiveModalMode] = useState<'persona' | 'live-voice' | 'chat-voice' | null>(null);
  const [voiceSettingsTick, setVoiceSettingsTick] = useState<number>(0);
  const [audioOutputMode, setAudioOutputModeState] = useState<AudioOutputMode>(() => getAudioOutputMode());
  const handleSaveAudioOutputMode = (mode: AudioOutputMode) => {
    setAudioOutputMode(mode);
    setAudioOutputModeState(mode);
    toast.success(`Audio output set to ${mode === 'headphones' ? 'Headphones' : 'Speaker'}`);
  };

  // Background Live Voice, Wake Word & Default Assistant states (all OFF by default)
  const [bgLiveEnabled, setBgLiveEnabledState] = useState<boolean>(() => isBackgroundLiveEnabled());
  const [ignoringBatteryOpt, setIgnoringBatteryOpt] = useState<boolean>(false);
  const [wakeWordEnabled, setWakeWordEnabledState] = useState<boolean>(() => isWakeWordEnabled());
  const [wakeWordEngine, setWakeWordEngineState] = useState<WakeWordEngineType>(() => getWakeWordEngineType());
  const [wakeWordSensitivity, setWakeWordSensitivityState] = useState<number>(() => getWakeWordSensitivity());
  const [porcupineKey, setPorcupineKeyState] = useState<string>(() => getPicovoiceAccessKey());
  const [showPorcupineKey, setShowPorcupineKey] = useState<boolean>(false);
  const [sierraPpnFile, setSierraPpnFileState] = useState<{ fileName: string; base64Data: string } | null>(() => getStoredPpnKeyword('sierra'));
  const [tylerPpnFile, setTylerPpnFileState] = useState<{ fileName: string; base64Data: string } | null>(() => getStoredPpnKeyword('tyler'));
  const [assistantModeEnabled, setAssistantModeEnabledState] = useState<boolean>(() => isAssistantModeEnabled());
  const [defaultAssistantStatus, setDefaultAssistantStatus] = useState<{
    isDefault: boolean;
    canRead: boolean;
    currentAssistant: string;
  } | null>(null);

  const sierraPpnInputRef = React.useRef<HTMLInputElement | null>(null);
  const tylerPpnInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    migrateVoiceConfigs();
    getDevicePermissionsStatus()
      .then((res) => setDevicePerms(res))
      .catch(() => {});
    const onLiveModelUpdated = () => {
      setLiveVoiceModelState(getStoredLiveModel());
      setLiveVoiceCustomModelState(getStoredLiveCustomModel());
    };
    const onDeviceCapsUpdated = () => {
      setDeviceCaps(getDeviceCapabilitiesConfig());
    };
    const onEmailAccountsUpdated = () => {
      setEmailAccounts(getConnectedEmailAccounts());
    };
    const onOpenRouterKeyUpdated = () => {
      setOpenRouterKey(getOpenRouterApiKey());
    };
    const onOpenRouterSettingsUpdated = () => {
      setOpenRouterSettingsState(getOpenRouterModelSettings());
    };
    window.addEventListener('sierra_live_model_updated', onLiveModelUpdated as EventListener);
    window.addEventListener('sierra_device_capabilities_updated', onDeviceCapsUpdated as EventListener);
    window.addEventListener('sierra_email_accounts_updated', onEmailAccountsUpdated as EventListener);
    window.addEventListener('sierra_openrouter_key_updated', onOpenRouterKeyUpdated as EventListener);
    window.addEventListener('sierra_openrouter_settings_updated', onOpenRouterSettingsUpdated as EventListener);

    let oauthListenerHandle: { remove: () => Promise<void> } | null = null;
    const emailPlugin = getSierraEmailPlugin();
    if (typeof emailPlugin?.addListener === 'function') {
      emailPlugin
        .addListener('oauthSignInComplete', (evt) => {
          if (evt?.ok && evt.email && evt.accountId) {
            const existing = getConnectedEmailAccounts();
            const provider = (evt.provider === 'outlook' ? 'outlook' : 'gmail') as EmailProviderType;
            const nextMeta = [
              ...existing.filter((a) => a.id.toLowerCase() !== evt.accountId!.toLowerCase()),
              {
                id: evt.accountId,
                provider,
                email: evt.email,
                displayName: evt.displayName || evt.email,
                oauthClientId: evt.clientId || emailFormClientId || DEFAULT_GMAIL_OAUTH_CLIENT_ID,
                redirectUri: evt.redirectUri || emailFormRedirectUri || DEFAULT_GMAIL_REDIRECT_URI,
                connectedAt: Date.now(),
                enabled: true,
              },
            ];
            saveConnectedEmailAccountsMetadata(nextMeta);
            setEmailAccounts(getConnectedEmailAccounts());
            setEmailFormAddress(evt.email);
            toast.success(`Signed in with Google as ${evt.email}! Tokens vaulted in Android Keystore.`);
          } else if (evt && !evt.ok) {
            toast.error(evt.reason || 'Google OAuth sign-in did not complete.');
          }
        })
        .then((h) => {
          oauthListenerHandle = h;
        })
        .catch(() => {});
    }

    SierraBackgroundVoice.checkBatteryOptimization()
      .then((res) => setIgnoringBatteryOpt(Boolean(res?.isIgnoringBatteryOptimizations)))
      .catch(() => {});
    SierraBackgroundVoice.checkDefaultAssistantStatus()
      .then((res) => {
        if (res) {
          setDefaultAssistantStatus(res);
          if (res.isDefault && !isAssistantModeEnabled()) {
            setAssistantModeEnabled(true);
            setAssistantModeEnabledState(true);
          }
        }
      })
      .catch(() => {});
    return () => {
      window.removeEventListener('sierra_live_model_updated', onLiveModelUpdated as EventListener);
      window.removeEventListener('sierra_device_capabilities_updated', onDeviceCapsUpdated as EventListener);
      window.removeEventListener('sierra_email_accounts_updated', onEmailAccountsUpdated as EventListener);
      window.removeEventListener('sierra_openrouter_key_updated', onOpenRouterKeyUpdated as EventListener);
      window.removeEventListener('sierra_openrouter_settings_updated', onOpenRouterSettingsUpdated as EventListener);
      if (oauthListenerHandle) {
        oauthListenerHandle.remove().catch(() => {});
      }
    };
  }, []);

  const handleToggleBackgroundLive = async () => {
    const next = !bgLiveEnabled;
    if (next) {
      try {
        await SierraBackgroundVoice.checkAndRequestPermissions();
      } catch (_) {}
    }
    setBackgroundLiveEnabled(next);
    setBgLiveEnabledState(next);
    toast.success(
      next
        ? 'Background Live voice enabled — sessions will stay active when switching apps or locking screen.'
        : 'Background Live voice disabled — sessions will end when leaving the app.'
    );
  };

  const handleRequestBatteryExemption = async () => {
    try {
      await SierraBackgroundVoice.requestBatteryOptimizationExemption();
      const check = await SierraBackgroundVoice.checkBatteryOptimization();
      setIgnoringBatteryOpt(Boolean(check?.isIgnoringBatteryOptimizations));
      toast.info('Opened Android battery optimization prompt for OmniAgent.');
    } catch (err: any) {
      toast.error(`Could not open battery exemption settings: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleImportPpnFile = (identity: CompanionIdentity, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.ppn')) {
      toast.error('Please select a valid Picovoice Porcupine (.ppn) keyword file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        saveStoredPpnKeyword(identity, file.name, base64);
        if (identity === 'sierra') {
          setSierraPpnFileState({ fileName: file.name, base64Data: base64 });
        } else {
          setTylerPpnFileState({ fileName: file.name, base64Data: base64 });
        }
        toast.success(`Imported ${file.name} for ${identity === 'tyler' ? 'Tyler' : 'Sierra'}!`);
        if (wakeWordEnabled) {
          await startWakeWordListener(getActiveIdentity());
        }
      } catch (err: any) {
        toast.error(`Failed to import .ppn file: ${err?.message || 'Invalid file'}`);
      } finally {
        if (sierraPpnInputRef.current) sierraPpnInputRef.current.value = '';
        if (tylerPpnInputRef.current) tylerPpnInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleToggleWakeWord = async () => {
    const next = !wakeWordEnabled;
    const activeId = getActiveIdentity();
    if (next) {
      try {
        await SierraBackgroundVoice.checkAndRequestPermissions();
      } catch (_) {}
      setWakeWordEnabled(true);
      setWakeWordEnabledState(true);
      const res = await startWakeWordListener(activeId);
      if (!res.started) {
        setWakeWordEnabled(false);
        setWakeWordEnabledState(false);
        toast.error(res.error || 'Wake word could not start — check setup instructions below.');
        return;
      }
      toast.success(`Wake word listener active for ${activeId === 'tyler' ? 'Tyler' : 'Sierra'}`);
    } else {
      setWakeWordEnabled(false);
      setWakeWordEnabledState(false);
      await stopWakeWordListener();
      toast.info('Wake word listener stopped and microphone released.');
    }
  };

  // Test status
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    latencyMs?: number;
    message?: string;
    error?: string;
  } | null>(null);

  // Save status
  const [isSaving, setIsSaving] = useState(false);

  const loadConfig = async (preferredProviderId?: string) => {
    setIsLoading(true);
    try {
      const data = await getProvidersConfig();
      setConfig(data);
      if (preferredProviderId) {
        setSelectedProviderId(preferredProviderId);
      } else {
        setSelectedProviderId((prev) => prev || data.activeProvider || 'gemini');
      }
    } catch (err: any) {
      console.error('Failed to load settings:', err);
      toast.error('Could not load AI provider configuration');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
    fetchOpenRouterFreeModels()
      .then((models) => setOpenRouterFreeModels(models))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
      if (typeof document !== 'undefined') {
        const el = document.getElementById(`settings-section-${initialSection}`);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }, [initialSection]);

  const jumpToSection = (sec: SettingsSectionId) => {
    setActiveSection(sec);
    if (typeof document !== 'undefined') {
      const el = document.getElementById(`settings-section-${sec}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  // Update form inputs automatically when selected provider changes
  useEffect(() => {
    if (!config || !selectedProviderId) return;
    const provider = config.providers[selectedProviderId];
    if (provider) {
      if (selectedProviderId === 'openrouter') {
        const latestOr = getOpenRouterModelSettings();
        setFormModel(latestOr.selectedModel || OPENROUTER_DEFAULT_PAID_MODEL);
        setCustomModelInput(latestOr.customModelSlug || '');
      } else {
        const meta = PROVIDER_METADATA[selectedProviderId];
        const isPreset = meta?.models.some((m) => m.id === provider.selectedModel);

        if (isPreset) {
          setFormModel(provider.selectedModel);
          setCustomModelInput(provider.customModel || '');
        } else if (provider.selectedModel && provider.selectedModel !== 'custom-model' && provider.selectedModel !== 'custom-ollama') {
          // Saved model is a custom model ID
          setFormModel(
            selectedProviderId === 'custom' ? 'custom-model' :
            selectedProviderId === 'ollama' ? 'custom-ollama' :
            'custom-model'
          );
          setCustomModelInput(provider.selectedModel);
        } else {
          setFormModel(meta?.models[0]?.id || '');
          setCustomModelInput(provider.customModel || '');
        }
      }

      const meta = PROVIDER_METADATA[selectedProviderId];
      setFormUrl(provider.baseUrl || meta?.defaultUrl || '');
      if (selectedProviderId === 'gemini') {
        setThinkingLevel(provider.thinkingLevel ? parseThinkingLevel(provider.thinkingLevel) : getGeminiThinkingLevel());
      }
      setFormKey(''); // Keep blank to avoid exposing credentials
      setTestResult(null);
      setShowKey(false);
    }
  }, [selectedProviderId, config]);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);

    const trimmedCustom = customModelInput.trim();
    let modelToUse: string;
    if (trimmedCustom) {
      modelToUse = trimmedCustom;
    } else if (formModel && formModel !== 'custom-model' && formModel !== 'custom-ollama') {
      modelToUse = formModel;
    } else {
      modelToUse = PROVIDER_METADATA[selectedProviderId]?.models[0]?.id || '';
    }

    try {
      const isExtendedThinking = selectedProviderId === 'gemini' && isGeminiLiveExtendedThinkingModel(modelToUse);
      const result = await testProviderConnection({
        providerId: selectedProviderId,
        apiKey: formKey.trim() || undefined,
        model: modelToUse || undefined,
        baseUrl: formUrl.trim() || undefined,
        liveWsUrl: liveVoiceWsUrl.trim() || undefined,
        ...(isExtendedThinking ? { thinkingLevel } : {}),
      });

      setTestResult(result);
      if (result.success) {
        toast.success(`Connected to ${PROVIDER_METADATA[selectedProviderId]?.name}!`);
      } else {
        toast.error(`Connection failed: ${result.error}`);
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        error: err.message || 'Unknown network error occurred',
      });
      toast.error('Failed to test connection');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveAndActivate = async (setAsActive: boolean = true) => {
    setIsSaving(true);
    try {
      const trimmedCustom = customModelInput.trim();
      let modelToUse: string;
      if (trimmedCustom) {
        modelToUse = trimmedCustom;
      } else if (formModel && formModel !== 'custom-model' && formModel !== 'custom-ollama') {
        modelToUse = formModel;
      } else {
        modelToUse = PROVIDER_METADATA[selectedProviderId]?.models[0]?.id || '';
      }

      const isExtendedThinking = selectedProviderId === 'gemini' && isGeminiLiveExtendedThinkingModel(modelToUse);
      if (selectedProviderId === 'gemini') {
        if (isExtendedThinking) {
          setGeminiThinkingLevel(thinkingLevel);
        }
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('sierra_live_voice_endpoint', liveVoiceWsUrl.trim() || DEFAULT_LIVE_WEBSOCKET_URL);
          if (isGeminiLiveModel(modelToUse)) {
            setStoredLiveModel(formModel && isGeminiLiveModel(formModel) ? formModel : modelToUse);
            setStoredLiveCustomModel(trimmedCustom);
            setLiveVoiceModelState(getStoredLiveModel());
            setLiveVoiceCustomModelState(trimmedCustom);
          } else {
            setStoredTextCustomModel(trimmedCustom);
          }
        }
      }

      const effectiveOrInputKey =
        selectedProviderId === 'openrouter'
          ? normalizeOpenRouterApiKey(formKey.trim() || openRouterKey)
          : '';
      if (selectedProviderId === 'openrouter' && effectiveOrInputKey && effectiveOrInputKey !== getOpenRouterApiKey()) {
        const cleanedOr = setOpenRouterApiKey(effectiveOrInputKey);
        setOpenRouterKey(cleanedOr);
      }

      await saveProviderConfig({
        activeProvider: setAsActive ? selectedProviderId : undefined,
        providerId: selectedProviderId,
        apiKey: (selectedProviderId === 'openrouter' ? effectiveOrInputKey : formKey.trim()) || undefined,
        model: modelToUse || undefined,
        customModel: selectedProviderId === 'openrouter' ? trimmedCustom : trimmedCustom || undefined,
        baseUrl: formUrl.trim() || undefined,
        thinkingLevel: isExtendedThinking ? thinkingLevel : undefined,
      });

      await loadConfig(selectedProviderId);
      toast.success(
        setAsActive 
          ? `${PROVIDER_METADATA[selectedProviderId]?.name} set as active AI provider!` 
          : `Settings saved for ${PROVIDER_METADATA[selectedProviderId]?.name}`
      );
    } catch (err: any) {
      toast.error(`Failed to save settings: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const currentProvider = config?.providers[selectedProviderId];
  const metadata = PROVIDER_METADATA[selectedProviderId];
  const activeProvider = config?.providers[config.activeProvider];

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[#0A0E14] overflow-hidden">
      {/* Stationary Top Header + Section Nav (Isolated from Scroll Pane so content never scrolls over header) */}
      <div className="shrink-0 relative z-30 bg-[#0A0E14] border-b border-[#C8CDD3]/15 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
        {/* Top Header */}
        <div
          className="px-4 sm:px-6 md:px-8 pb-4 border-b border-[#C8CDD3]/10 bg-[#0A0E14] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
          style={{ paddingTop: 'max(20px, env(safe-area-inset-top))' }}
        >
          <div>
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center border"
                style={{
                  backgroundColor: `rgba(${accentRgb}, 0.14)`,
                  borderColor: `rgba(${accentRgb}, 0.4)`,
                  color: accentHex,
                  boxShadow: `0 0 18px rgba(${accentRgb}, 0.18)`,
                }}
              >
                <SettingsIcon className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl md:text-2xl font-display font-bold tracking-tight text-white flex items-center gap-2">
                  System &amp; AI Settings
                </h1>
                <p className="text-xs text-[#C8CDD3]/70 mt-0.5">
                  Configure API keys, persona &amp; voice, assistant appearance, integrations, and diagnostics.
                </p>
              </div>
            </div>
          </div>

          {/* Current Active Provider Status Badge */}
          {config && (
            <div className="flex items-center gap-3 sci-card bg-[#0F1520]/90 border border-[#C8CDD3]/15 rounded-xl px-4 py-2.5">
              <div
                className="w-2.5 h-2.5 rounded-full animate-pulse"
                style={{ backgroundColor: accentHex, boxShadow: `0 0 8px ${accentHex}` }}
              />
              <div className="text-left">
                <div className="text-[10px] uppercase font-bold text-[#C8CDD3]/60 tracking-wider">Active Engine</div>
                <div className="text-xs font-semibold text-white">
                  {activeProvider?.name || 'Google Gemini'} •{' '}
                  <span style={{ color: accentHex }}>{activeProvider?.selectedModel}</span>
                </div>
              </div>
              {onNavigateToChat && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onNavigateToChat}
                  className="min-h-[48px] text-xs ml-2 text-[#C8CDD3] hover:text-white rounded-xl px-3"
                >
                  Chat <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Unified Reorganized 5-Section Navigation Bar */}
        <div
          data-testid="settings-section-nav"
          className="px-4 sm:px-6 md:px-8 pt-2.5 pb-2.5 flex items-center gap-2 overflow-x-auto bg-[#0A0E14]"
        >
          {([
            { id: 'keys' as const, label: '1. Account / API Keys', isActive: activeSection === 'keys' },
            {
              id: 'persona' as const,
              label: '2. Persona & Voice',
              isActive: activeSection === 'persona' || activeSection === 'live' || activeSection === 'chat',
            },
            { id: 'appearance' as const, label: '3. Appearance', isActive: activeSection === 'appearance' },
            { id: 'integrations' as const, label: '4. Integrations', isActive: activeSection === 'integrations' },
            { id: 'advanced' as const, label: '5. Advanced / Debug', isActive: activeSection === 'advanced' },
          ]).map((sec) => (
            <button
              key={sec.id}
              type="button"
              data-testid={`settings-nav-${sec.id}`}
              onClick={() => jumpToSection(sec.id)}
              style={
                sec.isActive
                  ? {
                      backgroundColor: `rgba(${accentRgb}, 0.16)`,
                      borderColor: `rgba(${accentRgb}, 0.45)`,
                      color: accentHex,
                      boxShadow: `0 0 14px rgba(${accentRgb}, 0.18)`,
                    }
                  : undefined
              }
              className={cn(
                "min-h-[48px] px-4 py-2 text-xs font-display font-bold uppercase tracking-wider rounded-xl border transition-all whitespace-nowrap shrink-0",
                sec.isActive
                  ? ""
                  : "text-[#C8CDD3]/75 hover:text-white hover:bg-[#131A26] border-transparent"
              )}
            >
              {sec.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated Scrollable Body Pane */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="p-4 sm:p-6 md:p-8 max-w-6xl w-full mx-auto flex flex-col gap-10 pb-24" data-tick={voiceSettingsTick}>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-16 gap-3 text-[#C8CDD3]/65">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: accentHex }} />
            <span className="text-sm">Loading provider configuration...</span>
          </div>
        ) : (
          <>
            {/* =====================================================================
                SECTION 2A: LIVE VOICE (part of Persona & Voice group)
               ===================================================================== */}
            <section
              id="settings-section-live"
              data-testid="settings-section-live"
              className="order-2 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Radio className="w-4 h-4" style={{ color: accentHex }} />
                    2A. Live Voice (Provider, Model, Voice, Barge-In &amp; STT)
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Configure real-time Live voice provider, model selection, spoken voice, barge-in gate, and on-device STT.
                  </p>
                </div>
              </div>

              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-5">
                {/* Live Provider + Live Model Picker */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="settings-live-voice-model-section">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Live Provider
                    </label>
                    <select
                      data-testid="settings-live-provider-select"
                      value={liveProvider}
                      onChange={(e) => {
                        const next = setLiveVoiceProvider(e.target.value as LiveVoiceProviderId);
                        setLiveProviderState(next);
                        toast.success(`Live provider set to ${next}`);
                      }}
                      className="w-full bg-zinc-950 border border-zinc-800 text-zinc-100 rounded-xl h-10 px-3 text-xs"
                    >
                      <option value="gemini">Gemini Live (Cloud)</option>
                      <option value="openrouter">OpenRouter (Cloud Uncensored)</option>
                      <option value="local">Local (on-phone)</option>
                    </select>
                  </div>

                  {liveProvider === 'gemini' ? (
                    <div>
                      <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                        Live Voice Model (Default: <code className="text-zinc-300">{DEFAULT_LIVE_MODEL}</code>)
                      </label>
                      <Select
                        value={liveVoiceModel}
                        onValueChange={(val) => {
                          setLiveVoiceModelState(val);
                          setStoredLiveModel(val);
                          toast.success(`Live voice model set to ${val}`);
                        }}
                      >
                        <SelectTrigger
                          data-testid="settings-live-voice-model-trigger"
                          className="w-full bg-zinc-950 border-zinc-800 text-zinc-100 rounded-xl h-10 text-xs"
                        >
                          <SelectValue placeholder="Select Live model" />
                        </SelectTrigger>
                        <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
                          {LIVE_MODELS.map((m) => {
                            const supportsTools = doesModelSupportFunctionCalling(m.id);
                            return (
                              <SelectItem key={m.id} value={m.id} className="text-xs">
                                {m.label}{!supportsTools ? ' — no tool support' : ''}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                      {!doesModelSupportFunctionCalling(liveVoiceCustomModel.trim() || liveVoiceModel) && (
                        <p className="text-[10px] font-semibold text-amber-400 mt-1">
                          no tool support
                        </p>
                      )}
                    </div>
                  ) : liveProvider === 'openrouter' ? (
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                        OpenRouter Live Model
                      </label>
                      <select
                        data-testid="settings-openrouter-live-model-select"
                        value={openRouterSettings.selectedModel}
                        onChange={(e) => {
                          const nextSlug = e.target.value;
                          const updated = saveOpenRouterModelSettings({
                            selectedModel: nextSlug,
                            customSlug: '',
                            customModelSlug: '',
                            tryFreeFirst: nextSlug.endsWith(':free') ? false : openRouterSettings.tryFreeFirst,
                          });
                          setOpenRouterSettingsState(updated);
                          toast.success(`OpenRouter Live model set to ${nextSlug}`);
                        }}
                        className="w-full bg-[#0A0E14] border border-[#C8CDD3]/20 text-slate-100 rounded-xl h-10 px-3 text-xs"
                      >
                        <option value={OPENROUTER_DEFAULT_PAID_MODEL}>
                          Dolphin Mistral 24B Venice (Paid Default)
                        </option>
                        {openRouterFreeModels.map((fm) => (
                          <option key={fm.id} value={fm.id}>
                            {formatOpenRouterFreeModelLabel(fm.name)} ({fm.id}) [FREE]
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C8CDD3]/80 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="settings-openrouter-live-try-free-toggle"
                          checked={contentMode === 'mature' ? false : openRouterSettings.tryFreeFirst}
                          disabled={contentMode === 'mature'}
                          onChange={(e) => {
                            const updated = saveOpenRouterModelSettings({
                              tryFreeFirst: e.target.checked,
                            });
                            setOpenRouterSettingsState(updated);
                          }}
                          className="rounded border-[#C8CDD3]/30 bg-[#0A0E14] accent-cyan-400 disabled:opacity-50"
                        />
                        <span>
                          {contentMode === 'mature'
                            ? 'Try free first (disabled in 18+ Mature mode — free models may refuse adult content)'
                            : 'Try free first (auto-falls back to paid default on 429/error)'}
                        </span>
                      </label>
                    </div>
                  ) : (
                    <div className="flex items-end">
                      <p className="text-xs text-[#C8CDD3]/70">
                        Local on-phone LLM &amp; Whisper STT models are managed in the Local Voice card below.
                      </p>
                    </div>
                  )}
                </div>

                {/* Thinking Level (Exclusively for Gemini 3.8 Live Extended Thinking) */}
                {isGeminiLiveExtendedThinkingModel(liveVoiceCustomModel.trim() || liveVoiceModel || customModelInput.trim() || formModel) && (
                  <div className="space-y-2 pt-2 border-t border-[#C8CDD3]/15">
                    <label
                      htmlFor="thinking-level-select"
                      className="text-xs font-bold text-[#C8CDD3]/75 uppercase tracking-wider block"
                    >
                      Thinking Level (Extended Thinking)
                    </label>
                    <select
                      id="thinking-level-select"
                      aria-label="Thinking Level"
                      data-testid="thinking-level-select"
                      value={thinkingLevel}
                      onChange={(e) => {
                        const validated = validateThinkingLevel(e.target.value);
                        setThinkingLevel(validated);
                        setGeminiThinkingLevel(validated);
                      }}
                      className="w-full bg-[#0A0E14] border border-[#C8CDD3]/20 text-white rounded-xl h-10 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                    </select>
                  </div>
                )}

                {/* Live Voice & Audio Output Mode */}
                <div className="pt-4 border-t border-[#C8CDD3]/15 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Live Voice, Accent &amp; Tone</div>
                    {(() => {
                      const liveCfg = getLiveVoiceConfig();
                      return (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-1 rounded-lg bg-[#0A0E14] border border-[#C8CDD3]/20 text-cyan-300 font-semibold">
                            Voice: {liveCfg.voiceId}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-[#0A0E14] border border-[#C8CDD3]/15 text-[#C8CDD3]">
                            Accent: {liveCfg.accent || 'Default (Neutral)'}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-[#0A0E14] border border-[#C8CDD3]/15 text-[#C8CDD3]">
                            Tone: {liveCfg.tone || 'Natural'}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-[#0A0E14] border border-[#C8CDD3]/20 rounded-xl">
                      <button
                        type="button"
                        onClick={() => handleSaveAudioOutputMode('speaker')}
                        style={
                          audioOutputMode === 'speaker'
                            ? { backgroundColor: accentHex, color: '#05080D' }
                            : undefined
                        }
                        className={cn(
                          "min-h-[40px] px-3 py-1 text-xs font-bold rounded-lg transition-all",
                          audioOutputMode === 'speaker'
                            ? "shadow-sm"
                            : "text-[#C8CDD3]/75 hover:text-white"
                        )}
                      >
                        Speaker
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAudioOutputMode('headphones')}
                        style={
                          audioOutputMode === 'headphones'
                            ? { backgroundColor: accentHex, color: '#05080D' }
                            : undefined
                        }
                        className={cn(
                          "min-h-[40px] px-3 py-1 text-xs font-bold rounded-lg transition-all",
                          audioOutputMode === 'headphones'
                            ? "shadow-sm"
                            : "text-[#C8CDD3]/75 hover:text-white"
                        )}
                      >
                        Headphones
                      </button>
                    </div>
                    <Button
                      onClick={() => setActiveModalMode('live-voice')}
                      style={{ backgroundColor: accentHex, color: '#05080D' }}
                      className="min-h-[44px] font-bold text-xs px-4 py-2 rounded-xl hover:opacity-90"
                    >
                      Live Voice Settings
                    </Button>
                  </div>
                </div>

                {/* Barge-In Sensitivity */}
                <div className="pt-4 border-t border-[#C8CDD3]/15 space-y-2">
                  <div className="text-xs font-semibold text-slate-200">Barge-In Sensitivity (Mic RMS Gate)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as const).map((sens) => (
                      <button
                        key={sens}
                        type="button"
                        onClick={() => {
                          setBargeInSensitivity(sens);
                          if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('sierra_bargein_sensitivity', sens);
                          }
                        }}
                        style={
                          bargeInSensitivity === sens
                            ? {
                                backgroundColor: `rgba(${accentRgb}, 0.16)`,
                                borderColor: accentHex,
                                color: accentHex,
                                boxShadow: `0 0 12px rgba(${accentRgb}, 0.16)`,
                              }
                            : undefined
                        }
                        className={cn(
                          "min-h-[44px] py-1.5 rounded-xl text-xs font-semibold uppercase tracking-wider border transition-all",
                          bargeInSensitivity === sens
                            ? ""
                            : "bg-[#0A0E14] border-[#C8CDD3]/15 text-[#C8CDD3]/75 hover:text-white"
                        )}
                      >
                        {sens === 'low' ? 'Low (0.025)' : sens === 'medium' ? 'Med (0.015)' : 'High (0.008)'}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>

              {/* On-Device STT (Whisper + Silero VAD) & Local Models */}
              <LocalVoiceSettingsCard />
            </section>

            {/* =====================================================================
                SECTION 2B: CHAT (provider, model, voice)
               ===================================================================== */}
            <section
              id="settings-section-chat"
              data-testid="settings-section-chat"
              className="order-2 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <MessageCircle className="w-4 h-4" style={{ color: accentHex }} />
                    2B. Chat (Provider, Model &amp; Voice)
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Choose your active Text Chat provider, model, and spoken-reply voice.
                  </p>
                </div>
              </div>

              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Chat AI Provider
                    </label>
                    <select
                      data-testid="settings-chat-provider-select"
                      value={selectedProviderId}
                      onChange={(e) => setSelectedProviderId(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl h-10 px-3 text-xs"
                    >
                      {Object.entries(PROVIDER_METADATA).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.name} {config?.activeProvider === id ? '(Active)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Chat Model
                    </label>
                    {selectedProviderId === 'openrouter' ? (
                      <div className="space-y-2">
                        <select
                          data-testid="settings-openrouter-chat-model-select"
                          value={openRouterSettings.selectedModel}
                          onChange={(e) => {
                            const nextSlug = e.target.value;
                            setFormModel(nextSlug);
                            setCustomModelInput('');
                            const updated = saveOpenRouterModelSettings({
                              selectedModel: nextSlug,
                              customSlug: '',
                              customModelSlug: '',
                              tryFreeFirst: nextSlug.endsWith(':free') ? false : openRouterSettings.tryFreeFirst,
                            });
                            setOpenRouterSettingsState(updated);
                          }}
                          className="w-full bg-[#0A0E14] border border-[#C8CDD3]/20 text-white rounded-xl h-10 px-3 text-xs"
                        >
                          <option value={OPENROUTER_DEFAULT_PAID_MODEL}>
                            Dolphin Mistral 24B Venice (Paid Default)
                          </option>
                          {metadata?.models
                            .filter((m) => m.id !== OPENROUTER_DEFAULT_PAID_MODEL && m.id !== 'custom-model')
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.id.endsWith(':free') ? formatOpenRouterFreeModelLabel(m.name) : m.name}
                              </option>
                            ))}
                          {openRouterFreeModels.map((fm) => (
                            <option key={fm.id} value={fm.id}>
                              {formatOpenRouterFreeModelLabel(fm.name)} ({fm.id}) [FREE]
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C8CDD3]/80 cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="settings-openrouter-chat-try-free-toggle"
                            checked={contentMode === 'mature' ? false : openRouterSettings.tryFreeFirst}
                            disabled={contentMode === 'mature'}
                            onChange={(e) => {
                              const updated = saveOpenRouterModelSettings({
                                tryFreeFirst: e.target.checked,
                              });
                              setOpenRouterSettingsState(updated);
                            }}
                            className="rounded border-[#C8CDD3]/30 bg-[#0A0E14] accent-cyan-400 disabled:opacity-50"
                          />
                          <span>
                            {contentMode === 'mature'
                              ? 'Try free first (disabled in 18+ Mature mode)'
                              : 'Try free first (auto-falls back to paid default on 429/error)'}
                          </span>
                        </label>
                      </div>
                    ) : (
                      <Select value={formModel} onValueChange={setFormModel}>
                        <SelectTrigger className="w-full bg-[#0A0E14] border-[#C8CDD3]/20 text-white rounded-xl h-10 text-xs">
                          <SelectValue placeholder="Select model" />
                        </SelectTrigger>
                        <SelectContent className="bg-[#0F1520] border-[#C8CDD3]/20 text-slate-100">
                          {metadata?.models.map((m) => {
                            const supportsTools =
                              selectedProviderId !== 'gemini' || doesModelSupportFunctionCalling(m.id, 'gemini');
                            return (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}{!supportsTools ? ' — no tool support' : ''}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#C8CDD3]/15">
                  <Button
                    variant="outline"
                    onClick={() => handleSaveAndActivate(false)}
                    disabled={isSaving}
                    className="min-h-[44px] border-[#C8CDD3]/25 hover:bg-[#151E2E] text-[#C8CDD3] hover:text-white px-4 rounded-xl text-xs"
                  >
                    Save Configuration
                  </Button>
                  <Button
                    data-testid="settings-set-active-chat-provider-btn"
                    onClick={() => handleSaveAndActivate(true)}
                    disabled={isSaving}
                    style={{ backgroundColor: accentHex, color: '#05080D' }}
                    className="min-h-[44px] font-bold px-4 rounded-xl text-xs gap-1.5 hover:opacity-90"
                  >
                    {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Set as Active Chat Provider
                  </Button>
                </div>

                {/* Text Chat Voice Controls (No duplicate OpenRouter API Key input here!) */}
                <div className="pt-4 border-t border-[#C8CDD3]/15 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-display font-bold text-white flex items-center gap-2">
                        <Volume2 className="w-4 h-4" style={{ color: accentHex }} />
                        Text Chat Voice
                      </div>
                      {(() => {
                        const chatCfg = getChatVoiceConfig();
                        const vEntry = OPEN_VOICE_POOL.find((v) => v.id === chatCfg.voiceId);
                        return (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                            <span className="px-2.5 py-1 rounded-lg bg-[#0A0E14] border border-[#C8CDD3]/20 text-cyan-300 font-semibold">
                              Provider: {chatCfg.provider === 'openrouter' ? 'OpenRouter Voice (HeyGen)' : 'Native Device TTS'}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-[#0A0E14] border border-[#C8CDD3]/15 text-[#C8CDD3]">
                              Voice: {vEntry?.name || chatCfg.voiceId}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={chatSpeechEnabled ? 'default' : 'outline'}
                        onClick={() => {
                          const next = !chatSpeechEnabled;
                          setChatSpeechEnabledState(next);
                          setChatSpeechEnabled(next);
                          if (!next) {
                            stopSpeaking('Disabled in Settings');
                          }
                          toast.success(next ? 'Text chat spoken replies enabled' : 'Text chat spoken replies muted');
                        }}
                        style={
                          chatSpeechEnabled
                            ? {
                                backgroundColor: `rgba(${accentRgb}, 0.16)`,
                                borderColor: accentHex,
                                color: accentHex,
                              }
                            : undefined
                        }
                        className={cn(
                          'min-h-[44px] text-xs px-3.5 rounded-xl border',
                          chatSpeechEnabled ? '' : 'border-[#C8CDD3]/20 text-[#C8CDD3]'
                        )}
                      >
                        {chatSpeechEnabled ? 'Spoken Replies: ON' : 'Spoken Replies: OFF'}
                      </Button>
                      <Button
                        onClick={() => setActiveModalMode('chat-voice')}
                        style={{ backgroundColor: accentHex, color: '#05080D' }}
                        className="min-h-[44px] font-bold text-xs px-3.5 rounded-xl hover:opacity-90"
                      >
                        Chat Voice Settings
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5 bg-[#0A0E14]/80 p-3 rounded-xl border border-[#C8CDD3]/15">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#C8CDD3]">Pitch (Native TTS)</span>
                        <span className="font-mono text-cyan-300">{ttsPitch.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.5"
                        max="1.8"
                        step="0.05"
                        value={ttsPitch}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setTtsPitchState(val);
                          setTtsPitch(val);
                        }}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1.5 bg-[#0A0E14]/80 p-3 rounded-xl border border-[#C8CDD3]/15">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#C8CDD3]">Speed / Rate (Native TTS Fallback Only)</span>
                        <span className="font-mono text-cyan-300">{ttsRate.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.6"
                        max="1.8"
                        step="0.05"
                        value={ttsRate}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setTtsRateState(val);
                          setTtsRate(val);
                        }}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </Card>
            </section>

            {/* =====================================================================
                SECTION 2: PERSONA & VOICE
               ===================================================================== */}
            <section
              id="settings-section-persona"
              data-testid="settings-section-persona"
              className="order-2 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Flame className="w-4 h-4 text-rose-400" />
                    2. Persona &amp; Content Mode
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Companion identity (Sierra / Tyler), 5-persona lineup, SFW vs Mature 18+ mode, and custom directives.
                  </p>
                </div>
              </div>

              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#C8CDD3]/15">
                  <div>
                    <CardTitle className="text-base font-display font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4" style={{ color: accentHex }} />
                      Companion Identity &amp; Persona
                    </CardTitle>
                    <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0A0E14] border border-[#C8CDD3]/20 text-xs text-[#C8CDD3]">
                      <span>{IDENTITIES[getActiveIdentity()]?.avatar}</span>
                      <span className="font-bold text-white">{IDENTITIES[getActiveIdentity()]?.name}</span>
                      <span className="text-[#C8CDD3]/40">•</span>
                      <span className="font-semibold text-cyan-300">{UNIFIED_PERSONAS[getActivePersonaId()]?.name}</span>
                    </div>
                  </div>
                  <Button
                    onClick={() => setActiveModalMode('persona')}
                    style={{ backgroundColor: accentHex, color: '#05080D' }}
                    className="min-h-[44px] font-bold text-xs px-4 py-2 rounded-xl hover:opacity-90"
                  >
                    Manage Persona
                  </Button>
                </div>

                {/* SFW vs Mature 18+ Content Mode */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div
                    onClick={() => handleContentModeSelect('sfw')}
                    className={cn(
                      "p-4 rounded-2xl border cursor-pointer transition-all space-y-2",
                      contentMode === 'sfw'
                        ? "bg-cyan-500/12 border-cyan-400/50 shadow-lg ring-1 ring-cyan-400/20"
                        : "bg-[#0A0E14]/70 border-[#C8CDD3]/15 hover:border-[#C8CDD3]/30"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-display font-bold text-sm text-white">SFW Mode</h4>
                      {contentMode === 'sfw' && (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/35">
                          Active Mode
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#C8CDD3]/80 leading-relaxed">
                      Natural, intelligent everyday conversation, coding, science, philosophy, and creative writing.
                    </p>
                  </div>

                  <div
                    onClick={() => handleContentModeSelect('mature')}
                    className={cn(
                      "p-4 rounded-2xl border cursor-pointer transition-all space-y-2",
                      contentMode === 'mature'
                        ? "bg-rose-950/25 border-rose-500/50 shadow-lg ring-1 ring-rose-500/20"
                        : "bg-[#0A0E14]/70 border-[#C8CDD3]/15 hover:border-[#C8CDD3]/30"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-display font-bold text-sm text-white">Mature / Adult Mode (18+)</h4>
                      {contentMode === 'mature' && (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                          Active Mode
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#C8CDD3]/80 leading-relaxed">
                      Adult-oriented discussions, flirtation, emotional intimacy, and consensual creative roleplay. Free models are not auto-picked in 18+ mode.
                    </p>
                  </div>
                </div>

                {/* Custom Directives */}
                <div className="space-y-2 pt-2 border-t border-[#C8CDD3]/15">
                  <label className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5" style={{ color: accentHex }} />
                    Custom Directives &amp; Boundaries for Sierra
                  </label>
                  <textarea
                    value={customDirectives}
                    onChange={(e) => setCustomDirectives(e.target.value)}
                    placeholder="Add custom preferences, nicknames, intimacy pacing, or specific topics..."
                    className="w-full bg-[#0A0E14] border border-[#C8CDD3]/20 text-white rounded-xl p-3 text-xs focus:ring-1 focus:ring-cyan-400 focus:outline-none min-h-[80px] resize-y font-sans"
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={handleSaveCustomDirectives}
                      style={{ backgroundColor: accentHex, color: '#05080D' }}
                      className="min-h-[44px] font-bold text-xs px-4 rounded-xl hover:opacity-90"
                    >
                      Save Custom Directives
                    </Button>
                  </div>
                </div>

                {/* Multi-Provider & Model Compatibility Matrix */}
                <div className="pt-2 border-t border-[#C8CDD3]/15 space-y-2">
                  <h3 className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider">
                    Multi-Provider &amp; Model Compatibility Matrix
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {Object.entries(PROVIDER_CONTENT_CAPABILITIES).map(([pId, cap]) => (
                      <div key={pId} className="p-3 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-xs text-white capitalize">{pId}</span>
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full border border-[#C8CDD3]/20 text-[#C8CDD3]">
                            {cap.matureBadge}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#C8CDD3]/70 leading-snug">{cap.notes}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            </section>

            {/* =====================================================================
                SECTION 1: ACCOUNT / API KEYS & ENDPOINTS (Single source of truth)
               ===================================================================== */}
            <section
              id="settings-section-keys"
              data-testid="settings-section-keys"
              className="order-1 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Key className="w-4 h-4" style={{ color: accentHex }} />
                    1. Account / API Keys &amp; Endpoints
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Single source of truth for API keys and provider endpoints. Only fields relevant to the selected provider are shown.
                  </p>
                </div>
              </div>

              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-5">
                {/* Unified OpenRouter Key (Single field for Live, Chat, and HeyGen TTS) */}
                <div className="space-y-2 bg-[#0A0E14]/80 p-4 rounded-xl border border-[#C8CDD3]/15">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5" style={{ color: accentHex }} />
                        OpenRouter API Key (Shared by OpenRouter Live, Chat &amp; HeyGen Voice)
                      </span>
                      <p className="text-[10.5px] text-[#C8CDD3]/70 mt-0.5">
                        Stored once and shared across OpenRouter Live, OpenRouter Chat, and HeyGen TTS ({OPENROUTER_TTS_MODEL}).
                      </p>
                    </div>
                    {openRouterKey || config?.providers?.openrouter?.hasKey ? (
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium shrink-0">
                        <Check className="w-3 h-3" /> Key Configured
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#C8CDD3]/50 shrink-0">Not set</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        data-testid="settings-openrouter-api-key-input"
                        type={showOpenRouterKey ? 'text' : 'password'}
                        value={openRouterKey}
                        onChange={(e) => setOpenRouterKey(e.target.value)}
                        placeholder="sk-or-v1-... (shared across Live, Chat & HeyGen TTS)"
                        className="bg-[#0F1520] border-[#C8CDD3]/20 text-white rounded-xl h-11 pr-10 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOpenRouterKey(!showOpenRouterKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C8CDD3]/50 hover:text-white"
                      >
                        {showOpenRouterKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <Button
                      size="sm"
                      data-testid="settings-save-openrouter-key-btn"
                      onClick={() => void handleSaveOpenRouterKey()}
                      style={{ backgroundColor: accentHex, color: '#05080D' }}
                      className="min-h-[44px] font-bold text-xs px-4 rounded-xl hover:opacity-90"
                    >
                      Save Key
                    </Button>
                  </div>
                </div>

                {/* Provider-Specific Key & Endpoint Configuration */}
                <div className="space-y-4 bg-[#0A0E14]/80 p-4 rounded-xl border border-[#C8CDD3]/15">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider">
                      Configure Provider Credentials &amp; Endpoint
                    </label>
                    <select
                      data-testid="settings-keys-provider-select"
                      value={selectedProviderId}
                      onChange={(e) => setSelectedProviderId(e.target.value)}
                      className="bg-[#0F1520] border border-[#C8CDD3]/20 text-white rounded-lg h-9 px-2.5 text-xs"
                    >
                      {Object.entries(PROVIDER_METADATA).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* API Key input for non-OpenRouter providers (since OpenRouter key is above) */}
                  {selectedProviderId !== 'openrouter' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider">
                          {metadata?.name} API Key {metadata?.needsKey ? '(Required)' : '(Optional)'}
                        </label>
                        {currentProvider?.hasKey && (
                          <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> Configured
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Input
                          data-testid="settings-provider-api-key-input"
                          type={showKey ? 'text' : 'password'}
                          value={formKey}
                          onChange={(e) => setFormKey(e.target.value)}
                          placeholder={
                            currentProvider?.hasKey
                              ? '•••••••••••••••••••••••• (Leave blank to keep saved key)'
                              : `Enter ${metadata?.name || ''} API key...`
                          }
                          className="bg-[#0F1520] border-[#C8CDD3]/20 text-white rounded-xl h-11 pr-10 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey(!showKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C8CDD3]/50 hover:text-white"
                        >
                          {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Show Gemini Live WebSocket Endpoint URL ONLY when Gemini Live / Gemini is selected */}
                  {(liveProvider === 'gemini' || selectedProviderId === 'gemini') && (
                    <div className="space-y-1.5" data-testid="settings-gemini-ws-url-field">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider">
                          Gemini Live WebSocket Endpoint URL
                        </label>
                        <button
                          type="button"
                          onClick={() => setLiveVoiceWsUrl(DEFAULT_LIVE_WEBSOCKET_URL)}
                          className="text-[10px] text-cyan-400 hover:underline"
                        >
                          Reset to default
                        </button>
                      </div>
                      <Input
                        value={liveVoiceWsUrl}
                        onChange={(e) => setLiveVoiceWsUrl(e.target.value)}
                        placeholder={DEFAULT_LIVE_WEBSOCKET_URL}
                        className="bg-[#0F1520] border-[#C8CDD3]/20 text-white rounded-xl h-10 font-mono text-xs"
                      />
                    </div>
                  )}

                  {/* Show API Base URL ONLY when custom/Ollama/OpenAI/Anthropic is selected */}
                  {(selectedProviderId === 'ollama' ||
                    selectedProviderId === 'custom' ||
                    selectedProviderId === 'openai' ||
                    selectedProviderId === 'anthropic') &&
                    metadata?.defaultUrl && (
                      <div className="space-y-1.5" data-testid="settings-provider-base-url-field">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider">
                            {metadata.name} API Base URL / Endpoint
                          </label>
                          <button
                            type="button"
                            onClick={() => setFormUrl(metadata.defaultUrl || '')}
                            className="text-[10px] text-cyan-400 hover:underline"
                          >
                            Reset to default
                          </button>
                        </div>
                        <Input
                          value={formUrl}
                          onChange={(e) => setFormUrl(e.target.value)}
                          placeholder={metadata.urlPlaceholder}
                          className="bg-[#0F1520] border-[#C8CDD3]/20 text-white rounded-xl h-10 font-mono text-xs"
                        />
                      </div>
                    )}

                  {testResult && (
                    <div
                      className={cn(
                        "p-3 rounded-xl border text-xs flex items-start gap-2",
                        testResult.success
                          ? "bg-green-500/10 border-green-500/30 text-green-300"
                          : "bg-red-500/10 border-red-500/30 text-red-300"
                      )}
                    >
                      <div className="flex-1">
                        <div className="font-semibold">
                          {testResult.success ? 'Connection Verified' : 'Connection Failed'}
                        </div>
                        <div className="text-[11px] opacity-90">{testResult.message || testResult.error}</div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <Button
                      variant="outline"
                      onClick={handleTestConnection}
                      disabled={isTesting}
                      className="min-h-[44px] border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 px-3.5 rounded-xl gap-1.5 text-xs"
                    >
                      {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5 text-cyan-400" />}
                      Test Connection
                    </Button>
                    <Button
                      onClick={() => handleSaveAndActivate(false)}
                      disabled={isSaving}
                      style={{ backgroundColor: accentHex, color: '#05080D' }}
                      className="min-h-[44px] font-bold text-xs px-4 rounded-xl hover:opacity-90"
                    >
                      Save Key &amp; Endpoint
                    </Button>
                  </div>
                </div>
              </Card>
            </section>

            {/* =====================================================================
                SECTION 3: ASSISTANT APPEARANCE (Independent Sierra & Tyler Accents)
               ===================================================================== */}
            <section
              id="settings-section-appearance"
              data-testid="settings-section-appearance"
              className="order-3 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2 flex-wrap gap-3">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Palette className="w-4 h-4" style={{ color: accentHex }} />
                    3. Assistant Appearance
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Customize independent glow &amp; accent colors for Sierra and Tyler (both default to Electric Cyan #00E5FF).
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="appearance-reset-btn"
                  onClick={() => {
                    resetAssistantAccents();
                    toast.success('Reset Sierra & Tyler accents to Electric Cyan (#00E5FF)');
                  }}
                  className="min-h-[48px] border-[#C8CDD3]/20 text-[#C8CDD3] hover:text-white hover:bg-[#151D2B] rounded-xl text-xs gap-1.5 px-4"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Both to #00E5FF
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['sierra', 'tyler'] as const).map((assistantId) => {
                  const idMeta = IDENTITIES[assistantId];
                  const colorVal = assistantId === 'tyler' ? accents.tyler : accents.sierra;
                  return (
                    <Card
                      key={assistantId}
                      data-testid={`appearance-card-${assistantId}`}
                      className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-11 h-11 rounded-full flex items-center justify-center text-lg border transition-all"
                            style={{
                              borderColor: colorVal,
                              backgroundColor: '#0A0E14',
                              boxShadow: `0 0 18px ${colorVal}44`,
                            }}
                          >
                            {idMeta.avatar}
                          </div>
                          <div>
                            <CardTitle className="text-base font-display font-bold text-white">
                              {idMeta.name} Accent
                            </CardTitle>
                            <CardDescription className="text-xs text-[#C8CDD3]/70">
                              Active across orb, mic glow, badges &amp; borders
                            </CardDescription>
                          </div>
                        </div>
                        <span
                          className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full border"
                          style={{
                            borderColor: `${colorVal}66`,
                            backgroundColor: `${colorVal}1A`,
                            color: colorVal,
                          }}
                        >
                          {colorVal}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {ASSISTANT_ACCENT_PRESETS.map((preset) => {
                          const isChosen = colorVal.toUpperCase() === preset.hex.toUpperCase();
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-label={`${idMeta.name} ${preset.label}`}
                              title={`${preset.label} (${preset.hex})`}
                              onClick={() => {
                                setAccentColorForIdentity(assistantId, preset.hex);
                                toast.success(`${idMeta.name} accent set to ${preset.label}`);
                              }}
                              className={cn(
                                'min-h-[48px] min-w-[48px] rounded-xl border flex items-center justify-center transition-all',
                                isChosen ? 'scale-105' : 'opacity-80 hover:opacity-100'
                              )}
                              style={{
                                backgroundColor: '#0A0E14',
                                borderColor: isChosen ? preset.hex : 'rgba(200, 205, 211, 0.2)',
                                boxShadow: isChosen ? `0 0 14px ${preset.hex}55` : undefined,
                              }}
                            >
                              <span
                                className="w-5 h-5 rounded-full border border-white/25"
                                style={{ backgroundColor: preset.hex }}
                              />
                            </button>
                          );
                        })}

                        <label
                          className="min-h-[48px] px-3 rounded-xl border border-[#C8CDD3]/20 bg-[#0A0E14] flex items-center gap-2 text-xs text-[#C8CDD3] cursor-pointer hover:border-[#C8CDD3]/40"
                          title={`Custom color picker for ${idMeta.name}`}
                        >
                          <input
                            type="color"
                            aria-label={`${idMeta.name} custom color`}
                            value={colorVal}
                            onChange={(e) => setAccentColorForIdentity(assistantId, e.target.value)}
                            className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                          />
                          <span>Custom</span>
                        </label>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>

            {/* =====================================================================
                SECTION 5: ADVANCED / DEBUG (manual model overrides, backup, diagnostics)
               ===================================================================== */}
            <section
              id="settings-section-advanced"
              data-testid="settings-section-advanced"
              className="order-5 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-amber-400" />
                    5. Advanced / Debug (Model Overrides, Backup, Background Voice &amp; Logs)
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    Manual model overrides, JSON backup export/import, background listening, wake word, and live diagnostic logs.
                  </p>
                </div>
              </div>

              {/* Manual Model Overrides & Custom Slugs Card */}
              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-4">
                <CardTitle className="text-sm font-display font-bold text-white uppercase tracking-wider">
                  Manual Model Overrides &amp; Custom Slugs
                </CardTitle>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider block mb-1">
                      OpenRouter Custom Model Slug
                    </label>
                    <Input
                      data-testid="settings-openrouter-custom-slug-input"
                      placeholder="e.g. nousresearch/hermes-3-llama-3.1-70b"
                      value={openRouterSettings.customModelSlug}
                      onChange={(e) => {
                        const updated = saveOpenRouterModelSettings({
                          customSlug: e.target.value,
                          customModelSlug: e.target.value,
                        });
                        setOpenRouterSettingsState(updated);
                      }}
                      className="bg-[#0A0E14] border-[#C8CDD3]/20 text-slate-100 rounded-xl h-10 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider block mb-1">
                      Gemini Live Custom Model Override
                    </label>
                    <Input
                      data-testid="settings-live-voice-custom-model-input"
                      placeholder={DEFAULT_LIVE_MODEL}
                      value={liveVoiceCustomModel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveVoiceCustomModelState(val);
                        setStoredLiveCustomModel(val);
                      }}
                      className="bg-[#0A0E14] border-[#C8CDD3]/20 text-slate-100 rounded-xl h-10 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#C8CDD3]/75 uppercase tracking-wider block mb-1">
                      Chat Provider Custom Model ID
                    </label>
                    <Input
                      data-testid="settings-chat-custom-model-input"
                      placeholder="Optional custom model ID"
                      value={customModelInput}
                      onChange={(e) => setCustomModelInput(e.target.value)}
                      className="bg-[#0A0E14] border-[#C8CDD3]/20 text-slate-100 rounded-xl h-10 text-xs font-mono"
                    />
                  </div>
                </div>
              </Card>

              {/* Local On-Device Memory & Backup (JSON Export / Import) */}
              <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5" style={{ color: accentHex }} />
                      Local On-Device Memory &amp; Backup (JSON)
                    </h4>
                    <p className="text-[11px] text-[#C8CDD3]/70 mt-1">
                      Per-conversation summaries ({summariesCount}/{MAX_CONVERSATION_SUMMARIES} stored) and chat history are kept on-device.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={backupFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportBackup}
                      className="hidden"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleExportBackup}
                      className="min-h-[44px] border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 text-xs px-3.5 rounded-xl gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                      Export Backup
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => backupFileInputRef.current?.click()}
                      className="min-h-[44px] border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 text-xs px-3.5 rounded-xl gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5 text-cyan-400" />
                      Import Backup
                    </Button>
                  </div>
                </div>
              </Card>

            {/* 4. Background Live Voice Section (Part 1 - Opt-in, Default OFF) */}
            <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-display font-bold text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-cyan-400" />
                    Keep Live voice running in the background
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    Keep talking with Sierra or Tyler while you switch tabs, open other Android apps, or turn off your screen. Uses an Android foreground service with an ongoing &quot;Sierra Live is active&quot; notification and Stop button.
                  </CardDescription>
                </div>
                <Button
                  data-testid="toggle-background-live-btn"
                  onClick={handleToggleBackgroundLive}
                  variant={bgLiveEnabled ? 'default' : 'outline'}
                  style={
                    bgLiveEnabled
                      ? { backgroundColor: accentHex, color: '#05080D' }
                      : undefined
                  }
                  className={cn(
                    'min-h-[44px] text-xs font-bold px-4 py-2 rounded-xl',
                    bgLiveEnabled
                      ? 'hover:opacity-90'
                      : 'border-[#C8CDD3]/25 text-[#C8CDD3] hover:bg-[#151E2E]'
                  )}
                >
                  {bgLiveEnabled ? 'Background Live: ON' : 'Background Live: OFF (Default)'}
                </Button>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
                    <span>Android Battery Optimization Exemption</span>
                    <span
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border font-medium',
                        ignoringBatteryOpt
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      )}
                    >
                      {ignoringBatteryOpt ? 'Unrestricted (Active)' : 'Optimized (May Throttle)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Android aggressively suspends background network sockets and microphone streams after a few minutes to save battery. Allowing OmniAgent to run unrestricted prevents Android from cutting off your Live conversation while the screen is off.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRequestBatteryExemption}
                  className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-9 px-3.5 rounded-xl shrink-0"
                >
                  {ignoringBatteryOpt ? 'Re-check Battery Settings' : 'Allow Unrestricted Battery'}
                </Button>
              </div>
            </Card>

            {/* 5. Wake Word Section (Part 2 - Opt-in, Default OFF) */}
            <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-display font-bold text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-400" />
                    Wake word
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    Lightweight on-device wake word listener inside the foreground service (&quot;Listening for wake word&quot;). Audio is processed locally and never leaves your phone until the wake word is detected. Only one identity listener runs at a time (currently <strong className="text-cyan-300">{getActiveIdentity() === 'tyler' ? 'Tyler' : 'Sierra'}</strong>).
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    data-testid="test-wake-word-btn"
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await triggerTestWakeWord(getActiveIdentity());
                    }}
                    className="border-amber-500/40 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 text-xs h-9 px-3.5 rounded-xl"
                  >
                    Test wake word
                  </Button>
                  <Button
                    data-testid="toggle-wake-word-btn"
                    onClick={handleToggleWakeWord}
                    variant={wakeWordEnabled ? 'default' : 'outline'}
                    className={cn(
                      'text-xs font-semibold px-4 py-2 rounded-xl h-9',
                      wakeWordEnabled
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'border-[#C8CDD3]/25 text-[#C8CDD3] hover:bg-[#151E2E]'
                    )}
                  >
                    {wakeWordEnabled ? 'Wake Word: ON' : 'Wake Word: OFF (Default)'}
                  </Button>
                </div>
              </div>

              {/* Engine Selection */}
              <div className="space-y-2 bg-[#0A0E14]/80 p-4 rounded-xl border border-[#C8CDD3]/15">
                <label className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider block">
                  Wake Word Engine
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                  <div
                    onClick={async () => {
                      setWakeWordEngineType('porcupine');
                      setWakeWordEngineState('porcupine');
                      if (wakeWordEnabled) {
                        const res = await startWakeWordListener(getActiveIdentity());
                        if (!res.started) {
                          setWakeWordEnabled(false);
                          setWakeWordEnabledState(false);
                          toast.error(res.error || 'Porcupine requires AccessKey and .ppn file.');
                        }
                      }
                    }}
                    className={cn(
                      'p-3.5 rounded-xl border cursor-pointer transition-all',
                      wakeWordEngine === 'porcupine'
                        ? 'bg-cyan-500/12 border-cyan-400/50 text-white'
                        : 'bg-[#0F1520]/80 border-[#C8CDD3]/15 text-[#C8CDD3]/75 hover:border-[#C8CDD3]/30'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Picovoice Porcupine (.ppn)</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/35 font-semibold">
                        Default • Low Battery
                      </span>
                    </div>
                    <p className="text-[11px] text-[#C8CDD3]/70 mt-1">
                      Dedicated on-device neural wake-word engine using your Picovoice AccessKey and custom &quot;Sierra&quot; or &quot;Tyler&quot; .ppn keyword models.
                    </p>
                  </div>

                  <div
                    onClick={async () => {
                      setWakeWordEngineType('speech_recognizer');
                      setWakeWordEngineState('speech_recognizer');
                      if (wakeWordEnabled) {
                        await startWakeWordListener(getActiveIdentity());
                      }
                    }}
                    className={cn(
                      'p-3.5 rounded-xl border cursor-pointer transition-all',
                      wakeWordEngine === 'speech_recognizer'
                        ? 'bg-amber-950/30 border-amber-500/50 text-white'
                        : 'bg-[#0F1520]/80 border-[#C8CDD3]/15 text-[#C8CDD3]/75 hover:border-[#C8CDD3]/30'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Android SpeechRecognizer Fallback</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">
                        experimental, uses more battery
                      </span>
                    </div>
                    <p className="text-[11px] text-[#C8CDD3]/70 mt-1">
                      Matches &quot;Sierra&quot; / &quot;Hey Sierra&quot; or &quot;Tyler&quot; / &quot;Hey Tyler&quot; without a .ppn file. Experimental, uses more battery.
                    </p>
                  </div>
                </div>
              </div>

              {/* Picovoice Porcupine Configuration (AccessKey + .ppn per Identity) */}
              {wakeWordEngine === 'porcupine' && (
                <div className="space-y-4 bg-[#0A0E14]/80 p-4 rounded-xl border border-[#C8CDD3]/15">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5 text-cyan-400" />
                        Picovoice AccessKey (Stored Locally, Never Logged)
                      </label>
                      {porcupineKey.trim() ? (
                        <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                          AccessKey Saved
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                          Required for Porcupine
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Input
                          type={showPorcupineKey ? 'text' : 'password'}
                          value={porcupineKey}
                          onChange={(e) => setPorcupineKeyState(e.target.value)}
                          placeholder="Paste your Picovoice Console AccessKey..."
                          className="bg-[#0F1520] border-[#C8CDD3]/20 text-white rounded-xl h-10 pr-10 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPorcupineKey(!showPorcupineKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C8CDD3]/50 hover:text-white"
                        >
                          {showPorcupineKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPicovoiceAccessKey(porcupineKey);
                          toast.success('Picovoice AccessKey saved locally on device.');
                        }}
                        style={{ backgroundColor: accentHex, color: '#05080D' }}
                        className="min-h-[40px] font-bold text-xs px-4 rounded-xl hover:opacity-90"
                      >
                        Save AccessKey
                      </Button>
                    </div>
                  </div>

                  {/* Per-identity .ppn keyword file imports */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#C8CDD3]/15">
                    {/* Sierra .ppn */}
                    <div className="p-3 rounded-xl bg-[#0F1520]/80 border border-[#C8CDD3]/15 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>✨ Sierra Keyword (.ppn)</span>
                          {getActiveIdentity() === 'sierra' && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-cyan-500/20 text-cyan-300 rounded">Active Identity</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#C8CDD3]/70 truncate mt-0.5">
                          {sierraPpnFile ? `Loaded: ${sierraPpnFile.fileName}` : 'No .ppn file imported'}
                        </div>
                      </div>
                      <input
                        ref={sierraPpnInputRef}
                        type="file"
                        accept=".ppn"
                        onChange={(e) => handleImportPpnFile('sierra', e)}
                        className="hidden"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => sierraPpnInputRef.current?.click()}
                        className="border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 text-xs h-8 px-3 rounded-lg shrink-0"
                      >
                        <Upload className="w-3 h-3 mr-1.5 text-cyan-400" />
                        Import .ppn
                      </Button>
                    </div>

                    {/* Tyler .ppn */}
                    <div className="p-3 rounded-xl bg-[#0F1520]/80 border border-[#C8CDD3]/15 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>⚡ Tyler Keyword (.ppn)</span>
                          {getActiveIdentity() === 'tyler' && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-cyan-500/20 text-cyan-300 rounded">Active Identity</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#C8CDD3]/70 truncate mt-0.5">
                          {tylerPpnFile ? `Loaded: ${tylerPpnFile.fileName}` : 'No .ppn file imported'}
                        </div>
                      </div>
                      <input
                        ref={tylerPpnInputRef}
                        type="file"
                        accept=".ppn"
                        onChange={(e) => handleImportPpnFile('tyler', e)}
                        className="hidden"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => tylerPpnInputRef.current?.click()}
                        className="border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 text-xs h-8 px-3 rounded-lg shrink-0"
                      >
                        <Upload className="w-3 h-3 mr-1.5 text-cyan-400" />
                        Import .ppn
                      </Button>
                    </div>
                  </div>

                  {/* Setup instructions when key or .ppn is missing */}
                  {(!porcupineKey.trim() || !(getActiveIdentity() === 'tyler' ? tylerPpnFile : sierraPpnFile)) && (
                    <div
                      data-testid="porcupine-setup-instructions"
                      className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/30 text-[11px] text-amber-200 space-y-1 leading-relaxed"
                    >
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        Setup required before enabling Porcupine Wake Word:
                      </div>
                      <ol className="list-decimal list-inside space-y-0.5 text-amber-200/90">
                        <li>Create a free account at <strong>console.picovoice.ai</strong> and copy your <strong>AccessKey</strong> above.</li>
                        <li>Train a custom wake word (&quot;Sierra&quot; or &quot;Tyler&quot;) for Web (WASM) or Android and download the <strong>.ppn</strong> file.</li>
                        <li>Tap <strong>Import .ppn</strong> for your active identity above, then toggle Wake Word ON.</li>
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {/* Sensitivity Slider */}
              <div className="space-y-2 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-zinc-300">Wake Word Sensitivity</span>
                  <span className="font-mono text-amber-400">{Math.round(wakeWordSensitivity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={wakeWordSensitivity}
                  onChange={async (e) => {
                    const val = parseFloat(e.target.value);
                    setWakeWordSensitivityState(val);
                    setWakeWordSensitivity(val);
                    if (wakeWordEnabled) {
                      await startWakeWordListener(getActiveIdentity());
                    }
                  }}
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-zinc-500">
                  <span>Fewer false alarms (10%)</span>
                  <span>Balanced (50%)</span>
                  <span>More responsive (100%)</span>
                </div>
              </div>
            </Card>

            {/* Diagnostic Debug Logs Card */}
            <Card
              data-testid="settings-debug-logs-card"
              className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-display font-bold text-white flex items-center gap-2">
                    <Bug className="w-4 h-4" style={{ color: accentHex }} />
                    Diagnostic Debug Logs ({debugLogs.length})
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    In-app telemetry across Live voice, Whisper STT, Local LLM, OpenRouter, Chat, and Tool execution.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="settings-copy-debug-logs-btn"
                    onClick={async () => {
                      const text = formatDebugLogs(debugLogs);
                      try {
                        await navigator.clipboard.writeText(text);
                        setCopiedLogs(true);
                        setTimeout(() => setCopiedLogs(false), 1800);
                        toast.success('Copied diagnostic logs to clipboard');
                      } catch {
                        toast.error('Clipboard unavailable');
                      }
                    }}
                    className="min-h-[48px] border-[#C8CDD3]/20 text-[#C8CDD3] hover:text-white rounded-xl text-xs gap-1.5 px-3.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedLogs ? 'Copied' : 'Copy All'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="settings-clear-debug-logs-btn"
                    onClick={() => {
                      clearDebugLogs();
                      toast.info('Cleared diagnostic debug logs');
                    }}
                    className="min-h-[48px] border-red-500/30 text-red-300 hover:bg-red-950/30 rounded-xl text-xs gap-1.5 px-3.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </Button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl bg-[#0A0E14] border border-[#C8CDD3]/15 p-3 font-mono text-[11px] space-y-1.5">
                {debugLogs.length === 0 ? (
                  <p className="text-[#C8CDD3]/50 py-4 text-center">No pipeline events recorded yet.</p>
                ) : (
                  debugLogs.slice(-150).map((entry, idx) => (
                    <div key={entry.id || `${entry.time}-${idx}`} className="text-[#C8CDD3]/85 break-words leading-relaxed">
                      <span className="text-[#C8CDD3]/45">[{entry.time}]</span>{' '}
                      <span style={{ color: accentHex }}>[{entry.stage}]</span>{' '}
                      <span>{entry.detail}</span>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Plain-Language Privacy & Listening Explanation */}
            <Card
              data-testid="voice-privacy-explanation-card"
              className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400 mt-0.5">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-2 text-xs text-[#C8CDD3]/85 leading-relaxed">
                  <h4 className="text-sm font-display font-bold text-white">
                    How Listening &amp; Privacy Work (Plain Summary)
                  </h4>
                  <ul className="list-disc list-inside space-y-1.5 text-[11px] text-[#C8CDD3]/70">
                    <li>
                      <strong className="text-white">Everything is OFF by default:</strong> Background Live voice, Wake word, and Android Assistant mode are strictly opt-in.
                    </li>
                    <li>
                      <strong className="text-white">Wake word mode (&quot;Listening for wake word&quot;):</strong> Only listens locally on your device for the wake word (&quot;Sierra&quot; or &quot;Tyler&quot;). <strong>No audio leaves your phone</strong> during wake-word listening until the wake word is detected and a Live session starts.
                    </li>
                    <li>
                      <strong className="text-white">Active Live session (&quot;Sierra Live is active&quot;):</strong> Audio is streamed to the selected Live engine only while a Live session is running. When Background Live is enabled, an ongoing notification with a one-tap <strong>Stop</strong> button is always shown whenever the microphone is live.
                    </li>
                    <li>
                      <strong className="text-white">Default Android Assistant:</strong> Never listens in the background on its own — it only starts a Live session when you invoke the Android system assistant gesture.
                    </li>
                    <li>
                      <strong className="text-white">How to turn each off:</strong> Toggle off <em>Keep Live voice running in the background</em> or <em>Wake word</em> above, tap <strong>Stop</strong> in the Android notification at any time, or change your Default digital assistant in Android Settings.
                    </li>
                  </ul>
                </div>
              </div>
            </Card>
            </section>

            {/* =====================================================================
                SECTION 4: INTEGRATIONS (Cloud Integrations, Assistant, Device Control & Email)
               ===================================================================== */}
            <section
              id="settings-section-integrations"
              data-testid="settings-section-integrations"
              className="order-4 space-y-6 scroll-mt-4"
            >
              <div className="flex items-center justify-between border-b border-[#C8CDD3]/15 pb-2">
                <div>
                  <h2 className="text-base font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Plug className="w-4 h-4" style={{ color: accentHex }} />
                    4. Integrations (GitHub, Supabase, Email &amp; Android Device Control)
                  </h2>
                  <p className="text-xs text-[#C8CDD3]/70">
                    External cloud accounts, Android Assistant integration, device permissions, and unified email layer.
                  </p>
                </div>
              </div>

              <Integrations embedded />

            {/* Default Android Assistant Section */}
            <Card className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-display font-bold text-white flex items-center gap-2">
                    <Cpu className="w-5 h-5" style={{ color: accentHex }} />
                    Default Android Assistant
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    Launch Sierra or Tyler hands-free with your phone&apos;s system assistant gesture (long-press power button or corner swipe). Opens the Live tab and immediately starts a Live voice session with your saved identity, persona, and voice.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {defaultAssistantStatus?.canRead && (
                    <span
                      data-testid="default-assistant-status-badge"
                      className={cn(
                        'text-[10px] px-2.5 py-1 rounded-full border font-semibold',
                        defaultAssistantStatus.isDefault
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-[#0A0E14] text-[#C8CDD3]/70 border-[#C8CDD3]/20'
                      )}
                    >
                      {defaultAssistantStatus.isDefault
                        ? 'Current Default Assistant'
                        : 'Not Default Assistant'}
                    </span>
                  )}
                  <Button
                    data-testid="toggle-assistant-mode-btn"
                    variant={assistantModeEnabled ? 'default' : 'outline'}
                    onClick={() => {
                      const next = !assistantModeEnabled;
                      setAssistantModeEnabled(next);
                      setAssistantModeEnabledState(next);
                      toast.success(
                        next
                          ? 'Android Assistant mode enabled in Sierra.'
                          : 'Android Assistant mode disabled.'
                      );
                    }}
                    style={
                      assistantModeEnabled
                        ? { backgroundColor: accentHex, color: '#05080D' }
                        : undefined
                    }
                    className={cn(
                      'min-h-[44px] text-xs font-bold px-3.5 py-2 rounded-xl',
                      assistantModeEnabled
                        ? 'hover:opacity-90'
                        : 'border-[#C8CDD3]/25 text-[#C8CDD3] hover:bg-[#151E2E]'
                    )}
                  >
                    {assistantModeEnabled ? 'Assistant Mode: ON' : 'Assistant Mode: OFF'}
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-slate-200">
                    Choose OmniAgent / Sierra in Android System Settings
                  </div>
                  <p className="text-[11px] text-[#C8CDD3]/70 leading-relaxed">
                    Tap the button to open Android&apos;s <strong>Default digital assistant app</strong> screen, then select <strong>OmniAgent</strong>. Once selected, holding the power button or swiping from the bottom corner will launch Sierra Live immediately.
                  </p>
                </div>
                <Button
                  data-testid="set-default-assistant-btn"
                  size="sm"
                  onClick={async () => {
                    try {
                      setAssistantModeEnabled(true);
                      setAssistantModeEnabledState(true);
                      await SierraBackgroundVoice.openDefaultAssistantSettings();
                      setTimeout(() => {
                        SierraBackgroundVoice.checkDefaultAssistantStatus()
                          .then((res) => {
                            if (res) setDefaultAssistantStatus(res);
                          })
                          .catch(() => {});
                      }, 1500);
                    } catch (err: any) {
                      toast.error(`Could not open Android Assistant settings: ${err?.message || 'Unknown error'}`);
                    }
                  }}
                  style={{ backgroundColor: accentHex, color: '#05080D' }}
                  className="min-h-[44px] font-bold text-xs px-4 rounded-xl shrink-0 hover:opacity-90"
                >
                  Set Sierra as default assistant
                </Button>
              </div>
            </Card>

            {/* 6B. Android Device Control & Permissions Section (Tasks 3 & 4) */}
            <Card
              data-testid="device-control-settings-card"
              className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-display font-bold text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-cyan-400" />
                    Android Device Control &amp; Permissions
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    Control which phone actions Sierra and Tyler are allowed to run via voice or chat tools. Actions marked <strong className="text-amber-300">Confirmation Required</strong> always read back the details and wait for you to say yes before executing.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const updated = await getDevicePermissionsStatus();
                    setDevicePerms(updated);
                    toast.success('Device permission statuses refreshed');
                  }}
                  className="border-[#C8CDD3]/25 hover:bg-[#151E2E] text-slate-200 text-xs h-9 px-3 rounded-xl"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh Status
                </Button>
              </div>

              {/* Single Toggle: "Let Sierra read my messages and call log" (on by default once permissions are granted) */}
              <div className="p-4 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                    <span>Let Sierra read my messages and call log</span>
                    <span
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border font-medium',
                        deviceCaps.readMessagesAndCallLogEnabled
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35'
                          : 'bg-[#0F1520] text-[#C8CDD3]/70 border-[#C8CDD3]/20'
                      )}
                    >
                      {deviceCaps.readMessagesAndCallLogEnabled ? 'ON (Default)' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#C8CDD3]/70 leading-relaxed">
                    Allows Sierra to read your incoming SMS messages (<code className="text-cyan-300">read_messages</code>) and recent phone call history (<code className="text-cyan-300">read_call_log</code>) aloud when you ask. Switch this off at any time without revoking Android system permissions.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    data-testid="toggle-read-messages-call-log-btn"
                    size="sm"
                    variant={deviceCaps.readMessagesAndCallLogEnabled ? 'default' : 'outline'}
                    onClick={() => {
                      const next = !deviceCaps.readMessagesAndCallLogEnabled;
                      const updated = setReadMessagesAndCallLogEnabled(next);
                      setDeviceCaps(updated);
                      toast.success(
                        next
                          ? 'Sierra can now read your messages and call log when permitted.'
                          : 'Turned off reading messages and call log.'
                      );
                    }}
                    style={
                      deviceCaps.readMessagesAndCallLogEnabled
                        ? { backgroundColor: accentHex, color: '#05080D' }
                        : undefined
                    }
                    className={cn(
                      'min-h-[40px] text-xs font-bold px-3.5 rounded-xl',
                      deviceCaps.readMessagesAndCallLogEnabled
                        ? 'hover:opacity-90'
                        : 'border-[#C8CDD3]/25 text-[#C8CDD3] hover:bg-[#151E2E]'
                    )}
                  >
                    {deviceCaps.readMessagesAndCallLogEnabled ? 'Enabled (ON)' : 'Disabled (OFF)'}
                  </Button>
                </div>
              </div>

              {/* Assistant Permissions Summary & Quick Request Row */}
              <div
                data-testid="assistant-permissions-summary"
                className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2.5"
              >
                <div className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                  Assistant Android Permissions Status
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      key: 'read_sms',
                      label: 'READ_SMS (Read Texts)',
                      status: devicePerms.readSms || 'prompt',
                      group: 'read_sms' as const,
                    },
                    {
                      key: 'call_log',
                      label: 'READ_CALL_LOG (Call History)',
                      status: devicePerms.callLog || 'prompt',
                      group: 'call_log' as const,
                    },
                    {
                      key: 'contacts',
                      label: 'READ_CONTACTS (Contacts)',
                      status: devicePerms.contacts,
                      group: 'contacts' as const,
                    },
                    {
                      key: 'phone',
                      label: 'CALL_PHONE (Direct Calls)',
                      status: devicePerms.phone,
                      group: 'phone' as const,
                    },
                    {
                      key: 'sms',
                      label: 'SEND_SMS (Direct SMS)',
                      status: devicePerms.sms,
                      group: 'sms' as const,
                    },
                    {
                      key: 'calendar',
                      label: 'READ/WRITE_CALENDAR',
                      status: devicePerms.calendar,
                      group: 'calendar' as const,
                    },
                  ].map((permItem) => {
                    const isGranted = permItem.status === 'granted';
                    return (
                      <div
                        key={permItem.key}
                        data-testid={`permission-status-${permItem.key}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-zinc-200 truncate">
                            {permItem.label}
                          </div>
                          <div
                            className={cn(
                              'text-[10px] font-mono',
                              isGranted ? 'text-emerald-400' : 'text-amber-400'
                            )}
                          >
                            {isGranted ? 'Granted' : `Status: ${permItem.status}`}
                          </div>
                        </div>
                        {!isGranted && (
                          <Button
                            data-testid={`request-assistant-perm-${permItem.key}`}
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const nextPerms = await requestDeviceCapabilityPermission(permItem.group);
                              setDevicePerms(nextPerms);
                              toast.info(`Updated ${permItem.label} permission status`);
                            }}
                            className="border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-[10px] h-8 px-3 rounded-lg shrink-0"
                          >
                            Request
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Direct SMS Toggle (off by default) */}
              <div className="p-4 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                    <span>Direct SMS Sending (SEND_SMS Permission)</span>
                    <span
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border font-medium',
                        deviceCaps.directSmsEnabled
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-[#0F1520] text-[#C8CDD3]/70 border-[#C8CDD3]/20'
                      )}
                    >
                      {deviceCaps.directSmsEnabled ? 'Direct SMS: ON' : 'Default: Pre-fill SMS App'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#C8CDD3]/70 leading-relaxed">
                    By default, <code className="text-cyan-300">send_text</code> opens your default messaging app with the recipient and message pre-filled so you can press send yourself. Turn this on to allow sending SMS directly via Android <code className="text-cyan-300">SmsManager</code> after verbal confirmation.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    data-testid="toggle-direct-sms-btn"
                    size="sm"
                    variant={deviceCaps.directSmsEnabled ? 'default' : 'outline'}
                    onClick={() => {
                      const next = !deviceCaps.directSmsEnabled;
                      const updated = setDirectSmsEnabled(next);
                      setDeviceCaps(updated);
                      toast.success(
                        next
                          ? 'Direct SMS enabled (requires SEND_SMS permission and verbal confirmation).'
                          : 'Direct SMS disabled — send_text will open your SMS app pre-filled.'
                      );
                    }}
                    className={cn(
                      'text-xs font-semibold h-9 px-3 rounded-xl',
                      deviceCaps.directSmsEnabled
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'border-[#C8CDD3]/25 text-[#C8CDD3] hover:bg-[#151E2E]'
                    )}
                  >
                    {deviceCaps.directSmsEnabled ? 'Direct SMS: ON' : 'Direct SMS: OFF (Default)'}
                  </Button>
                </div>
              </div>

              {/* Per-Capability List */}
              <div className="space-y-2.5">
                {DEVICE_CAPABILITIES.map((cap) => {
                  const isEnabled = deviceCaps.enabled[cap.id] !== false;
                  let permGranted = true;
                  let permLabel = 'No Runtime Permission Needed';
                  if (cap.requiredPermissionGroup === 'contacts') {
                    permGranted = devicePerms.contacts === 'granted';
                    permLabel = permGranted ? 'READ_CONTACTS: Granted' : `READ_CONTACTS: ${devicePerms.contacts}`;
                  } else if (cap.requiredPermissionGroup === 'read_sms') {
                    permGranted = devicePerms.readSms === 'granted';
                    permLabel = permGranted ? 'READ_SMS: Granted' : `READ_SMS: ${devicePerms.readSms || 'prompt'}`;
                  } else if (cap.requiredPermissionGroup === 'call_log') {
                    permGranted = devicePerms.callLog === 'granted';
                    permLabel = permGranted ? 'READ_CALL_LOG: Granted' : `READ_CALL_LOG: ${devicePerms.callLog || 'prompt'}`;
                  } else if (cap.requiredPermissionGroup === 'phone') {
                    permGranted = devicePerms.phone === 'granted';
                    permLabel = permGranted ? 'CALL_PHONE: Granted' : `CALL_PHONE: ${devicePerms.phone} (falls back to dialer)`;
                  } else if (cap.requiredPermissionGroup === 'sms') {
                    permGranted = !deviceCaps.directSmsEnabled || devicePerms.sms === 'granted';
                    permLabel = deviceCaps.directSmsEnabled
                      ? (devicePerms.sms === 'granted' ? 'SEND_SMS: Granted' : `SEND_SMS: ${devicePerms.sms}`)
                      : 'Pre-filled SMS Intent (No permission needed)';
                  } else if (cap.requiredPermissionGroup === 'calendar') {
                    permGranted = devicePerms.calendar === 'granted';
                    permLabel = permGranted ? 'CALENDAR: Granted' : `CALENDAR: ${devicePerms.calendar}`;
                  } else if (cap.requiredPermissionGroup === 'call_screening') {
                    permGranted = Boolean(devicePerms.callScreeningRole);
                    permLabel = permGranted
                      ? 'Call Screening Role: Active'
                      : 'Call Screening Role: Not Granted (local list still saved)';
                  } else if (cap.requiredPermissionGroup === 'alarm') {
                    permGranted = true;
                    permLabel = 'SET_ALARM (Install-time)';
                  }

                  const needsPermissionButton =
                    cap.requiredPermissionGroup !== 'none' &&
                    cap.requiredPermissionGroup !== 'alarm' &&
                    !(cap.requiredPermissionGroup === 'sms' && !deviceCaps.directSmsEnabled);

                  return (
                    <div
                      key={cap.id}
                      data-testid={`device-capability-row-${cap.id}`}
                      className="p-3.5 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{cap.label}</span>
                          <code className="text-[10px] px-1.5 py-0.5 rounded bg-[#0F1520] border border-[#C8CDD3]/20 text-cyan-300 font-mono">
                            {cap.id}
                          </code>
                          {cap.requiresConfirmation ? (
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                              Confirmation Required
                            </span>
                          ) : (
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-[#0F1520] text-[#C8CDD3]/70 border border-[#C8CDD3]/20 font-medium">
                              No Confirmation Needed
                            </span>
                          )}
                          <span
                            className={cn(
                              'text-[9.5px] px-2 py-0.5 rounded-full border font-medium',
                              permGranted
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            )}
                          >
                            {permLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#C8CDD3]/70 leading-relaxed">{cap.description}</p>
                        <p className="text-[10px] text-[#C8CDD3]/55 leading-relaxed">
                          <strong>Rationale:</strong> {cap.rationale}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {needsPermissionButton && (
                          <Button
                            data-testid={`request-permission-${cap.id}`}
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const nextPerms = await requestDeviceCapabilityPermission(cap.requiredPermissionGroup);
                              setDevicePerms(nextPerms);
                              toast.info(`Updated permission status for ${cap.label}`);
                            }}
                            className="border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-[11px] h-9 px-3 rounded-lg"
                          >
                            {cap.requiredPermissionGroup === 'call_screening'
                              ? 'Grant Call Screening Role'
                              : 'Request Permission'}
                          </Button>
                        )}
                        <Button
                          data-testid={`toggle-capability-${cap.id}`}
                          size="sm"
                          variant={isEnabled ? 'default' : 'outline'}
                          onClick={() => {
                            const next = !isEnabled;
                            const updated = setDeviceCapabilityEnabled(cap.id as DeviceCapabilityId, next);
                            setDeviceCaps(updated);
                            toast.success(`${cap.label} ${next ? 'enabled' : 'disabled'}`);
                          }}
                          style={
                            isEnabled
                              ? { backgroundColor: accentHex, color: '#05080D' }
                              : undefined
                          }
                          className={cn(
                            'text-[11px] font-bold h-9 px-3 rounded-lg',
                            isEnabled
                              ? 'hover:opacity-90'
                              : 'border-[#C8CDD3]/25 text-[#C8CDD3]/70 hover:bg-[#151E2E]'
                          )}
                        >
                          {isEnabled ? 'Enabled' : 'Disabled'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* 6b. Unified Email Layer (Gmail, Outlook, Yahoo — Android Keystore Encrypted) */}
            <Card
              data-testid="email-accounts-settings-card"
              className="sci-card bg-[#0F1520]/90 border-[#C8CDD3]/15 rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-display font-bold text-white flex items-center gap-2">
                    <Lock className="w-5 h-5 text-cyan-400" />
                    Unified Email Layer (Gmail, Outlook, Yahoo)
                  </CardTitle>
                  <CardDescription className="text-xs text-[#C8CDD3]/70 mt-1">
                    100% on-device email access across Gmail (REST OAuth), Outlook (Microsoft Graph OAuth), and Yahoo (SSL IMAP/SMTP App Password). OAuth tokens and Yahoo app passwords are stored strictly in Android Keystore encrypted storage—never in localStorage and never logged.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowEmailSetupGuides(!showEmailSetupGuides)}
                  className="border-[#C8CDD3]/25 hover:bg-[#151E2E] text-xs text-slate-200 h-9 rounded-xl"
                >
                  {showEmailSetupGuides ? 'Hide OAuth & Yahoo Setup Steps' : 'Show OAuth & Yahoo Setup Steps'}
                </Button>
              </div>

              {showEmailSetupGuides && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl bg-[#0A0E14] border border-[#C8CDD3]/15 text-xs">
                  {(['gmail', 'outlook', 'yahoo'] as const).map((prov) => {
                    const guide = EMAIL_PROVIDER_SETUP_GUIDES[prov];
                    return (
                      <div key={prov} className="space-y-2 p-3 rounded-lg bg-[#0F1520] border border-[#C8CDD3]/15">
                        <div className="font-bold text-slate-100">{guide.title}</div>
                        <ul className="space-y-1 text-[11px] text-[#C8CDD3]/70 leading-relaxed">
                          {guide.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Connected Email Accounts List */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider">
                  Connected Accounts ({emailAccounts.length})
                </div>
                {emailAccounts.length === 0 ? (
                  <p className="text-xs text-[#C8CDD3]/60 bg-[#0A0E14]/80 border border-[#C8CDD3]/15 rounded-xl p-3">
                    No email accounts connected yet. Connect Gmail, Outlook, or Yahoo below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {emailAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/35">
                            {acc.provider}
                          </span>
                          <span className="text-xs font-semibold text-white">{acc.displayName}</span>
                          <span className="text-xs font-mono text-zinc-400">&lt;{acc.email}&gt;</span>
                          <span className="text-[10px] text-emerald-400 font-mono">Keystore-Vaulted</span>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await disconnectEmailAccount(acc.id);
                            setEmailAccounts(getConnectedEmailAccounts());
                            toast.info(`Disconnected ${acc.email} and wiped Keystore credentials.`);
                          }}
                          className="border-red-800/60 text-red-300 hover:bg-red-950/50 text-[11px] h-7 px-2.5 rounded-lg"
                        >
                          Disconnect
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Connect Account Form */}
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                    Connect Email Account (Stored in Android Keystore)
                  </div>
                  {emailFormProvider === 'gmail' && (
                    <div>
                      <input
                        ref={googleCredsFileInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportGoogleCredentialsJson}
                        className="hidden"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid="gmail-import-credentials-json-btn"
                        onClick={() => googleCredsFileInputRef.current?.click()}
                        className="border-zinc-700 text-zinc-200 hover:bg-zinc-900 text-[11px] h-7 px-2.5 rounded-lg"
                      >
                        <Upload className="w-3.5 h-3.5 mr-1.5" />
                        Import Google Credentials JSON
                      </Button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">Provider</label>
                    <select
                      value={emailFormProvider}
                      onChange={(e) => {
                        const next = e.target.value as EmailProviderType;
                        setEmailFormProvider(next);
                        if (next === 'gmail') {
                          const cid = emailFormClientId.trim() || DEFAULT_GMAIL_OAUTH_CLIENT_ID;
                          setEmailFormClientId(cid);
                          setEmailFormRedirectUri(deriveGoogleAndroidRedirectUri(cid));
                        } else if (next === 'outlook') {
                          setEmailFormRedirectUri(EMAIL_PROVIDER_SETUP_GUIDES.outlook.redirectUri);
                        }
                      }}
                      className="w-full bg-zinc-900 border border-zinc-800 text-white rounded-lg h-9 px-2.5 text-xs"
                    >
                      <option value="gmail">Gmail (Google OAuth)</option>
                      <option value="outlook">Outlook (Microsoft Graph OAuth)</option>
                      <option value="yahoo">Yahoo Mail (IMAP/SMTP App Password)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">Email Address</label>
                    <Input
                      placeholder="you@example.com"
                      value={emailFormAddress}
                      onChange={(e) => setEmailFormAddress(e.target.value)}
                      className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">Display Label</label>
                    <Input
                      placeholder="Personal Gmail"
                      value={emailFormDisplayName}
                      onChange={(e) => setEmailFormDisplayName(e.target.value)}
                      className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs"
                    />
                  </div>
                </div>

                {emailFormProvider === 'yahoo' ? (
                  <div>
                    <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                      Yahoo 16-Character App Password (Saved Only to Android Keystore)
                    </label>
                    <Input
                      type="password"
                      placeholder="xxxx xxxx xxxx xxxx"
                      value={emailFormYahooAppPassword}
                      onChange={(e) => setEmailFormYahooAppPassword(e.target.value)}
                      className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                          OAuth Client ID
                        </label>
                        <Input
                          placeholder={emailFormProvider === 'gmail' ? 'xxxx.apps.googleusercontent.com' : 'Microsoft Application (client) ID'}
                          value={emailFormClientId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEmailFormClientId(val);
                            if (emailFormProvider === 'gmail') {
                              setEmailFormRedirectUri(deriveGoogleAndroidRedirectUri(val));
                            }
                          }}
                          className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                          Redirect URI
                        </label>
                        <Input
                          value={emailFormRedirectUri}
                          onChange={(e) => setEmailFormRedirectUri(e.target.value)}
                          className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                          OAuth Auth Code (Optional if pasting token)
                        </label>
                        <Input
                          type="password"
                          placeholder="Authorization code"
                          value={emailFormAuthCode}
                          onChange={(e) => setEmailFormAuthCode(e.target.value)}
                          className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                          Access Token (Keystore Only)
                        </label>
                        <Input
                          type="password"
                          placeholder="ya29... / eyJ..."
                          value={emailFormAccessToken}
                          onChange={(e) => setEmailFormAccessToken(e.target.value)}
                          className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 uppercase font-semibold block mb-1">
                          Refresh Token (Keystore Only)
                        </label>
                        <Input
                          type="password"
                          placeholder="1//... / M.C..."
                          value={emailFormRefreshToken}
                          onChange={(e) => setEmailFormRefreshToken(e.target.value)}
                          className="bg-zinc-900 border-zinc-800 text-white h-9 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {emailFormProvider === 'gmail' && (
                    <Button
                      size="sm"
                      data-testid="gmail-native-oauth-signin-btn"
                      onClick={async () => {
                        const res = await startNativeGmailOAuthSignIn({
                          clientId: emailFormClientId.trim() || DEFAULT_GMAIL_OAUTH_CLIENT_ID,
                          redirectUri: emailFormRedirectUri.trim() || DEFAULT_GMAIL_REDIRECT_URI,
                          email: emailFormAddress.trim() || undefined,
                          displayName: emailFormDisplayName.trim() || undefined,
                        });
                        if (!res.ok) {
                          toast.error(res.reason || 'Could not launch Google Sign-In.');
                          return;
                        }
                        toast.info('Opened Google Sign-In — approve Gmail access to return to OmniAgent.');
                      }}
                      className="min-h-[40px] font-bold text-xs px-3.5 rounded-lg hover:opacity-90"
                      style={{ backgroundColor: accentHex, color: '#05080D' }}
                    >
                      Sign in with Google (Gmail)
                    </Button>
                  )}
                  {emailFormProvider !== 'yahoo' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!emailFormClientId.trim()) {
                          toast.error('Enter your OAuth Client ID first.');
                          return;
                        }
                        const url = buildOAuthAuthorizeUrl({
                          provider: emailFormProvider,
                          clientId: emailFormClientId,
                          redirectUri: emailFormRedirectUri,
                          loginHint: emailFormAddress,
                        });
                        window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      className="border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/15 text-xs h-9 rounded-lg"
                    >
                      Open {emailFormProvider === 'gmail' ? 'Google' : 'Microsoft'} OAuth URL
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={async () => {
                      let cleanEmail = emailFormAddress.trim();
                      let accountId = cleanEmail ? `${emailFormProvider}-${cleanEmail.toLowerCase()}` : '';
                      if (emailFormProvider !== 'yahoo' && emailFormAuthCode.trim() && !emailFormAccessToken.trim()) {
                        try {
                          const ex = await getSierraEmailPlugin().exchangeOAuthCode({
                            accountId,
                            provider: emailFormProvider,
                            email: cleanEmail,
                            code: emailFormAuthCode.trim(),
                            clientId: emailFormClientId.trim() || DEFAULT_GMAIL_OAUTH_CLIENT_ID,
                            redirectUri: emailFormRedirectUri.trim() || DEFAULT_GMAIL_REDIRECT_URI,
                          });
                          if (!ex.ok) {
                            toast.error(ex.reason || 'OAuth code exchange failed.');
                            return;
                          }
                          if (ex.email && !cleanEmail) {
                            cleanEmail = ex.email;
                            setEmailFormAddress(cleanEmail);
                          }
                          if (ex.accountId && !accountId) {
                            accountId = ex.accountId;
                          }
                        } catch (err: any) {
                          toast.error(err?.message || 'OAuth code exchange failed.');
                          return;
                        }
                      }

                      if (!cleanEmail) {
                        toast.error('Please enter your email address (or use Sign in with Google).');
                        return;
                      }
                      if (!accountId) {
                        accountId = `${emailFormProvider}-${cleanEmail.toLowerCase()}`;
                      }

                      const res = await connectEmailAccountWithKeystore(
                        {
                          id: accountId,
                          provider: emailFormProvider,
                          email: cleanEmail,
                          displayName: emailFormDisplayName.trim() || cleanEmail,
                          oauthClientId: emailFormClientId.trim() || undefined,
                          redirectUri: emailFormRedirectUri.trim() || undefined,
                          enabled: true,
                        },
                        {
                          accessToken: emailFormAccessToken.trim() || undefined,
                          refreshToken: emailFormRefreshToken.trim() || undefined,
                          appPassword: emailFormYahooAppPassword.trim() || undefined,
                          clientId: emailFormClientId.trim() || undefined,
                        },
                      );
                      if (!res.ok) {
                        toast.error(res.reason || 'Failed to save credentials to Android Keystore.');
                        return;
                      }
                      setEmailAccounts(getConnectedEmailAccounts());
                      setEmailFormAuthCode('');
                      setEmailFormAccessToken('');
                      setEmailFormRefreshToken('');
                      setEmailFormYahooAppPassword('');
                      toast.success(`Connected ${cleanEmail} (${emailFormProvider}) in Android Keystore!`);
                    }}
                    className="bg-cyan-500 hover:bg-cyan-400 text-[#05080D] text-xs font-bold h-9 px-3.5 rounded-lg"
                  >
                    Save Account to Keystore
                  </Button>
                </div>
              </div>

              {/* Email Actions Enable/Disable Toggles */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#C8CDD3] uppercase tracking-wider">
                  Unified Email Actions (All Live &amp; Text Models)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {EMAIL_TOOL_NAMES.map((toolName: EmailActionName) => {
                    const enabled = emailToolsEnabled[toolName] !== false;
                    const needsConfirm = toolName === 'email_send' || toolName === 'email_delete';
                    return (
                      <div
                        key={toolName}
                        className="p-2.5 rounded-xl bg-[#0A0E14]/80 border border-[#C8CDD3]/15 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-mono font-semibold text-white">{toolName}</div>
                          <div className="text-[10px] text-[#C8CDD3]/65">
                            {needsConfirm ? 'App Confirm Dialog' : 'No Confirm Needed'}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant={enabled ? 'default' : 'outline'}
                          onClick={() => {
                            const next = !enabled;
                            setEmailToolEnabled(toolName, next);
                            setEmailToolsEnabledState(getEmailToolsEnabledConfig());
                          }}
                          style={
                            enabled
                              ? { backgroundColor: accentHex, color: '#05080D' }
                              : undefined
                          }
                          className={cn(
                            'text-[10px] font-bold h-8 px-2.5 rounded-lg',
                            enabled ? 'hover:opacity-90' : 'border-[#C8CDD3]/25 text-[#C8CDD3]/70'
                          )}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
            </section>
          </>
        )}
        </div>
      </div>

      <PersonaVoiceModal
        isOpen={activeModalMode !== null}
        mode={activeModalMode || 'persona'}
        onClose={() => setActiveModalMode(null)}
        onChanged={(newIdentity) => {
          notifyIdentityChanged(newIdentity);
          setTtsPitchState(getTtsPitch());
          setTtsRateState(getTtsRate());
          setChatSpeechEnabledState(isChatSpeechEnabled());
          setVoiceSettingsTick((t) => t + 1);
          if (isWakeWordEnabled()) {
            startWakeWordListener(getActiveIdentity()).catch(() => {});
          }
        }}
      />
    </div>
  );
}

