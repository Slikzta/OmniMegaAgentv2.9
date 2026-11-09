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
  Upload
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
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

interface SettingsProps {
  onNavigateToChat?: () => void;
}

export default function SettingsView({ onNavigateToChat }: SettingsProps) {
  const [config, setConfig] = useState<ProvidersConfigResponse | null>(null);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('gemini');
  const [activeTab, setActiveTab] = useState<'providers' | 'voice' | 'sierra'>('providers');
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

  // OpenRouter TTS Voice API Key (masked, stored locally on the device)
  const [openRouterKey, setOpenRouterKey] = useState<string>(() => getOpenRouterApiKey());
  const [showOpenRouterKey, setShowOpenRouterKey] = useState<boolean>(false);

  const handleSaveOpenRouterKey = () => {
    setOpenRouterApiKey(openRouterKey);
    toast.success("OpenRouter TTS API key saved securely on device!");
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
    window.addEventListener('sierra_live_model_updated', onLiveModelUpdated as EventListener);
    window.addEventListener('sierra_device_capabilities_updated', onDeviceCapsUpdated as EventListener);
    window.addEventListener('sierra_email_accounts_updated', onEmailAccountsUpdated as EventListener);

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
  }, []);

  // Update form inputs automatically when selected provider changes
  useEffect(() => {
    if (!config || !selectedProviderId) return;
    const provider = config.providers[selectedProviderId];
    if (provider) {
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

      await saveProviderConfig({
        activeProvider: setAsActive ? selectedProviderId : undefined,
        providerId: selectedProviderId,
        apiKey: formKey.trim() || undefined,
        model: modelToUse || undefined,
        customModel: trimmedCustom || undefined,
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
    <div className="flex-1 flex flex-col h-full bg-zinc-950 overflow-y-auto">
      {/* Top Header */}
      <div
        className="px-6 md:px-8 pb-6 md:pb-8 border-b border-zinc-800 bg-zinc-900/30 backdrop-blur-xl sticky top-0 z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        style={{ paddingTop: 'max(24px, env(safe-area-inset-top))' }}
      >
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <SettingsIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                System & AI Settings
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Manage AI intelligence providers, secure API credentials, voice audio pipeline, and Android APK deployment.
              </p>
            </div>
          </div>
        </div>

        {/* Current Active Provider Status Badge */}
        {config && (
          <div className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 shadow-sm">
            <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
            <div className="text-left">
              <div className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">Active Engine</div>
              <div className="text-xs font-semibold text-white">
                {activeProvider?.name || 'Google Gemini'} • <span className="text-purple-400">{activeProvider?.selectedModel}</span>
              </div>
            </div>
            {onNavigateToChat && (
              <Button 
                size="sm" 
                variant="ghost" 
                onClick={onNavigateToChat}
                className="h-7 text-xs ml-2 text-zinc-400 hover:text-white"
              >
                Chat <ArrowRight className="w-3 h-3 ml-1" />
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="px-6 md:px-8 pt-6 pb-2 border-b border-zinc-800 flex gap-2">
        <button
          onClick={() => setActiveTab('providers')}
          className={cn(
            "px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all",
            activeTab === 'providers' 
              ? "bg-purple-600/20 text-purple-300 border border-purple-500/40" 
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          )}
        >
          AI Providers & Engines
        </button>
        <button
          onClick={() => setActiveTab('sierra')}
          className={cn(
            "px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-1.5",
            activeTab === 'sierra' 
              ? "bg-rose-600/20 text-rose-300 border border-rose-500/40" 
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          )}
        >
          <Flame className="w-3.5 h-3.5 text-rose-400" />
          Sierra & Content Modes
        </button>
        <button
          onClick={() => setActiveTab('voice')}
          className={cn(
            "px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all",
            activeTab === 'voice' 
              ? "bg-purple-600/20 text-purple-300 border border-purple-500/40" 
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          )}
        >
          Live Voice & Audio
        </button>
      </div>

      <div className="p-6 md:p-8 max-w-6xl w-full mx-auto space-y-8">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-16 gap-3 text-zinc-500">
            <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
            <span className="text-sm">Loading provider configuration...</span>
          </div>
        ) : activeTab === 'providers' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Provider Selector Column */}
            <div className="lg:col-span-4 space-y-3">
              <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-widest px-1">
                Supported Providers
              </h2>
              {Object.entries(PROVIDER_METADATA).map(([id, meta]) => {
                const isSelected = selectedProviderId === id;
                const isActive = config?.activeProvider === id;
                const provInfo = config?.providers[id];

                return (
                  <div
                    key={id}
                    onClick={() => setSelectedProviderId(id)}
                    className={cn(
                      "p-4 rounded-2xl border cursor-pointer transition-all duration-200 relative",
                      isSelected 
                        ? "bg-zinc-900 border-purple-500/50 shadow-md ring-1 ring-purple-500/20" 
                        : "bg-zinc-900/40 border-zinc-800/80 hover:bg-zinc-900 hover:border-zinc-700"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          "w-3 h-3 rounded-full flex items-center justify-center",
                          isActive ? "bg-green-500" : provInfo?.hasKey ? "bg-purple-500" : "bg-zinc-600"
                        )} />
                        <span className="font-semibold text-sm text-white">{meta.name}</span>
                      </div>
                      {isActive && (
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 border border-green-500/30">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-1">{meta.badge}</p>
                    {PROVIDER_CONTENT_CAPABILITIES[id] && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className={cn(
                          "text-[9px] font-semibold px-2 py-0.5 rounded-full border",
                          PROVIDER_CONTENT_CAPABILITIES[id].matureSupport === 'full' 
                            ? "bg-rose-500/15 text-rose-300 border-rose-500/30" 
                            : PROVIDER_CONTENT_CAPABILITIES[id].matureSupport === 'permissive'
                            ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                            : PROVIDER_CONTENT_CAPABILITIES[id].matureSupport === 'moderate'
                            ? "bg-blue-500/15 text-blue-300 border-blue-500/30"
                            : "bg-zinc-800 text-zinc-400 border-zinc-700"
                        )}>
                          {PROVIDER_CONTENT_CAPABILITIES[id].matureBadge}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-3 mt-3 pt-3 border-t border-zinc-800/60 text-[11px] text-zinc-400">
                      <span>Model: <strong className="text-zinc-200 font-medium">{provInfo?.selectedModel || meta.models[0]?.name}</strong></span>
                      {provInfo?.hasKey && (
                        <span className="text-purple-400 ml-auto flex items-center gap-1">
                          <Check className="w-3 h-3" /> Configured
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Provider Configuration Details Column */}
            <div className="lg:col-span-8">
              <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl overflow-hidden">
                <CardHeader className="border-b border-zinc-800/80 bg-zinc-900/80 p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                        {metadata?.name}
                        {config?.activeProvider === selectedProviderId && (
                          <span className="text-xs bg-green-500/10 text-green-400 border border-green-500/20 px-2 py-0.5 rounded-full font-medium">
                            Currently Active
                          </span>
                        )}
                      </CardTitle>
                      <CardDescription className="text-xs text-zinc-400 mt-1">
                        {metadata?.description}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-6 space-y-6">
                  {/* Capabilities Matrix */}
                  <div>
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider block mb-2">
                      Capabilities Breakdown
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className={cn(
                        "p-2.5 rounded-xl border text-xs flex items-center gap-2",
                        currentProvider?.capabilities.streaming 
                          ? "bg-purple-950/20 border-purple-800/40 text-purple-300" 
                          : "bg-zinc-900 border-zinc-800 text-zinc-500"
                      )}>
                        <Zap className="w-3.5 h-3.5" /> Streaming Chat
                      </div>
                      <div className={cn(
                        "p-2.5 rounded-xl border text-xs flex items-center gap-2",
                        currentProvider?.capabilities.multimodal 
                          ? "bg-purple-950/20 border-purple-800/40 text-purple-300" 
                          : "bg-zinc-900 border-zinc-800 text-zinc-500"
                      )}>
                        <Layers className="w-3.5 h-3.5" /> Vision / Files
                      </div>
                      <div className={cn(
                        "p-2.5 rounded-xl border text-xs flex items-center gap-2",
                        currentProvider?.capabilities.grounding 
                          ? "bg-purple-950/20 border-purple-800/40 text-purple-300" 
                          : "bg-zinc-900 border-zinc-800 text-zinc-500"
                      )}>
                        <Globe className="w-3.5 h-3.5" /> Live Search Grounding
                      </div>
                      <div className={cn(
                        "p-2.5 rounded-xl border text-xs flex items-center gap-2",
                        currentProvider?.capabilities.liveVoice 
                          ? "bg-purple-950/20 border-purple-800/40 text-purple-300" 
                          : "bg-zinc-900 border-zinc-800 text-zinc-500"
                      )}>
                        <Volume2 className="w-3.5 h-3.5" /> Live Voice API
                      </div>
                    </div>
                  </div>

                  {/* Conversational & Adult Capability Callout */}
                  {PROVIDER_CONTENT_CAPABILITIES[selectedProviderId] && (
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Flame className="w-4 h-4 text-rose-400" />
                        <span className="text-xs font-bold text-zinc-200">
                          Conversational & Adult Capability: {PROVIDER_CONTENT_CAPABILITIES[selectedProviderId].matureBadge}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {PROVIDER_CONTENT_CAPABILITIES[selectedProviderId].notes}
                      </p>
                      {PROVIDER_CONTENT_CAPABILITIES[selectedProviderId].recommendedModels.length > 0 && (
                        <div className="text-[11px] text-zinc-500 pt-0.5">
                          Recommended Models: <span className="text-zinc-300 font-mono">{PROVIDER_CONTENT_CAPABILITIES[selectedProviderId].recommendedModels.join(", ")}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Model Selection */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Model Selection & Manual Override
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <Select value={formModel} onValueChange={setFormModel}>
                          <SelectTrigger className="w-full bg-zinc-900 border-zinc-800 text-white rounded-xl h-11">
                            <SelectValue placeholder="Select model" />
                          </SelectTrigger>
                          <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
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
                        {selectedProviderId === 'gemini' &&
                          !doesModelSupportFunctionCalling(customModelInput.trim() || formModel, 'gemini') && (
                            <p className="text-[10px] font-semibold text-amber-400 mt-1">
                              no tool support
                            </p>
                          )}
                        <p className="text-[10px] text-zinc-500 mt-1">
                          Preset catalog models including Gemini 3.8 Live variants.
                        </p>
                      </div>

                      <div>
                        <Input
                          placeholder="Type custom model name (overrides dropdown)"
                          value={customModelInput}
                          onChange={(e) => setCustomModelInput(e.target.value)}
                          className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-11 text-xs"
                        />
                        <p className="text-[10px] text-zinc-500 mt-1">
                          {customModelInput.trim() ? (
                            <span className="text-purple-400 font-medium">
                              Active override: &quot;{customModelInput.trim()}&quot;
                            </span>
                          ) : (
                            "Optional free-text model ID. Overrides dropdown when filled."
                          )}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Thinking Level (Exclusively for Gemini 3.8 Live Extended Thinking) */}
                  {selectedProviderId === 'gemini' && isGeminiLiveExtendedThinkingModel(customModelInput.trim() || formModel) && (
                    <div className="space-y-2">
                      <label
                        htmlFor="thinking-level-select"
                        className="text-xs font-bold text-zinc-400 uppercase tracking-wider block"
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
                        className="w-full bg-zinc-900 border border-zinc-800 text-white rounded-xl h-11 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                      >
                        <option value="LOW">LOW</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="HIGH">HIGH</option>
                      </select>
                      <p className="text-[10px] text-zinc-500 mt-1">
                        Required for <code className="text-zinc-400">gemini-3.8-live-extended-thinking</code>. Sent in <code className="text-zinc-400">setup.generationConfig.thinkingConfig.thinkingLevel</code> (<code className="text-zinc-400">LOW</code>, <code className="text-zinc-400">MEDIUM</code>, <code className="text-zinc-400">HIGH</code>).
                      </p>
                    </div>
                  )}

                  {/* Live Voice WebSocket Endpoint URL */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-purple-400" />
                        Live Voice WebSocket Endpoint URL
                      </label>
                      <button
                        type="button"
                        onClick={() => setLiveVoiceWsUrl(DEFAULT_LIVE_WEBSOCKET_URL)}
                        className="text-[11px] text-purple-400 hover:underline"
                      >
                        Reset to default
                      </button>
                    </div>
                    <Input
                      value={liveVoiceWsUrl}
                      onChange={(e) => setLiveVoiceWsUrl(e.target.value)}
                      placeholder={DEFAULT_LIVE_WEBSOCKET_URL}
                      className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-11 font-mono text-xs"
                    />
                    <p className="text-[11px] text-zinc-500">
                      WebSocket connection endpoint for bidirectional live voice streaming (<code className="text-zinc-400">BidiGenerateContent</code>). Fully editable for proxies or custom gateways.
                    </p>
                  </div>

                  {/* Base URL (for OpenAI, Anthropic, Custom, Ollama) */}
                  {metadata?.defaultUrl && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                          API Base URL / Endpoint
                        </label>
                        <button
                          type="button"
                          onClick={() => setFormUrl(metadata.defaultUrl || '')}
                          className="text-[11px] text-purple-400 hover:underline"
                        >
                          Reset to default
                        </button>
                      </div>
                      <Input
                        value={formUrl}
                        onChange={(e) => setFormUrl(e.target.value)}
                        placeholder={metadata.urlPlaceholder}
                        className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-11 font-mono text-xs"
                      />
                      <p className="text-[11px] text-zinc-500">
                        Custom endpoints allow connecting to local gateways, proxies, or compatible providers.
                      </p>
                    </div>
                  )}

                  {/* API Key */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                        API Key {metadata?.needsKey ? '(Required)' : '(Optional)'}
                      </label>
                      {currentProvider?.isEnvKey ? (
                        <span className="text-[11px] text-green-400 flex items-center gap-1 font-medium bg-green-500/10 px-2.5 py-0.5 rounded-full border border-green-500/20">
                          <Check className="w-3 h-3" /> System Environment Key Configured
                        </span>
                      ) : currentProvider?.hasKey ? (
                        <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-medium bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                          <ShieldCheck className="w-3 h-3" /> Saved & Configured (Protected)
                        </span>
                      ) : metadata?.needsKey ? (
                        <span className="text-[11px] text-amber-400 flex items-center gap-1 font-medium bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                          <AlertCircle className="w-3 h-3" /> Key Needed
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          Optional / Local
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        type={showKey ? 'text' : 'password'}
                        value={formKey}
                        onChange={(e) => setFormKey(e.target.value)}
                        placeholder={
                          currentProvider?.isEnvKey
                            ? 'Using server GEMINI_API_KEY (leave empty or enter custom key)'
                            : currentProvider?.hasKey
                            ? '•••••••••••••••••••••••• (Leave blank to keep saved key)'
                            : 'Enter API key...'
                        }
                        className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-11 pr-10 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {currentProvider?.hasKey && !formKey ? (
                      <p className="text-[11px] text-emerald-400/90 flex items-center gap-1.5 font-medium">
                        <Check className="w-3.5 h-3.5" /> A secure key is stored for {metadata?.name}. Leave this field blank to keep it untouched.
                      </p>
                    ) : (
                      <p className="text-[11px] text-zinc-500">
                        Keys are protected securely and never exposed in plain-text client bundles.
                      </p>
                    )}
                  </div>

                  {/* Test Connection Result Box */}
                  <AnimatePresence>
                    {testResult && (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className={cn(
                          "p-4 rounded-xl border text-xs flex items-start gap-3",
                          testResult.success
                            ? "bg-green-500/10 border-green-500/30 text-green-300"
                            : "bg-red-500/10 border-red-500/30 text-red-300"
                        )}
                      >
                        {testResult.success ? (
                          <Check className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1">
                          <div className="font-semibold">
                            {testResult.success ? 'Connection Verified' : 'Connection Failed'}
                            {testResult.latencyMs !== undefined && ` (${testResult.latencyMs}ms latency)`}
                          </div>
                          <div className="mt-1 text-[11px] opacity-90">
                            {testResult.message || testResult.error}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>

                <CardFooter className="border-t border-zinc-800/80 bg-zinc-900/40 p-6 flex flex-wrap items-center justify-between gap-4">
                  <Button
                    variant="outline"
                    onClick={handleTestConnection}
                    disabled={isTesting}
                    className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 h-10 px-4 rounded-xl gap-2 text-xs font-semibold"
                  >
                    {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5 text-purple-400" />}
                    Test Connection
                  </Button>

                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      onClick={() => handleSaveAndActivate(false)}
                      disabled={isSaving}
                      className="border-zinc-700 hover:bg-zinc-800 text-zinc-300 h-10 px-4 rounded-xl text-xs"
                    >
                      Save Configuration
                    </Button>
                    <Button
                      onClick={() => handleSaveAndActivate(true)}
                      disabled={isSaving}
                      className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold h-10 px-5 rounded-xl shadow-lg shadow-purple-600/20 text-xs gap-2"
                    >
                      {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Set as Active Engine
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            </div>
          </div>
        ) : activeTab === 'sierra' ? (
          /* Sierra Persona & Content Modes Tab */
          <div className="space-y-6">
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6">
              <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                <Flame className="w-5 h-5 text-rose-400" />
                Sierra Conversational Assistant & Content Handling
              </CardTitle>
              <CardDescription className="text-xs text-zinc-400 mt-1">
                Configure Sierra's conversational style, adult/mature capabilities, multi-provider model selection, and privacy controls.
              </CardDescription>

              {/* Mode Selection Grid */}
              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* SFW Mode Card */}
                <div 
                  onClick={() => handleContentModeSelect('sfw')}
                  className={cn(
                    "p-5 rounded-2xl border cursor-pointer transition-all space-y-3 relative",
                    contentMode === 'sfw'
                      ? "bg-emerald-950/20 border-emerald-500/50 shadow-lg ring-1 ring-emerald-500/20"
                      : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-white">SFW Mode</h4>
                        <span className="text-[10px] text-emerald-400 font-medium">Standard Conversational</span>
                      </div>
                    </div>
                    {contentMode === 'sfw' && (
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Active Mode
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Natural, intelligent, unrestricted everyday conversation. Companionship, humor, technical discussions, coding, science, philosophy, business, and creative writing.
                  </p>
                  <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Tone: Warm, sharp, empathetic</span>
                    <Button 
                      size="sm" 
                      variant={contentMode === 'sfw' ? "default" : "outline"}
                      className={cn("h-7 text-xs rounded-lg", contentMode === 'sfw' ? "bg-emerald-600 text-white" : "border-zinc-700 text-zinc-300")}
                      onClick={(e) => { e.stopPropagation(); handleContentModeSelect('sfw'); }}
                    >
                      {contentMode === 'sfw' ? "Selected" : "Select SFW"}
                    </Button>
                  </div>
                </div>

                {/* Mature / Adult Mode Card */}
                <div 
                  onClick={() => handleContentModeSelect('mature')}
                  className={cn(
                    "p-5 rounded-2xl border cursor-pointer transition-all space-y-3 relative",
                    contentMode === 'mature'
                      ? "bg-rose-950/25 border-rose-500/50 shadow-lg ring-1 ring-rose-500/20"
                      : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                        <Flame className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-white">Mature / Adult Mode (18+)</h4>
                        <span className="text-[10px] text-rose-400 font-medium">Flirtation, Intimacy & Consensual Roleplay</span>
                      </div>
                    </div>
                    {contentMode === 'mature' && (
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                        Active Mode
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Adult-oriented discussions, flirtation, emotional intimacy, sensual banter, and consensual creative roleplay. No unnecessary refusals, moralizing, or artificial lectures.
                  </p>
                  <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Tone: Passionate, candid, affectionate</span>
                    <Button 
                      size="sm" 
                      variant={contentMode === 'mature' ? "default" : "outline"}
                      className={cn("h-7 text-xs rounded-lg", contentMode === 'mature' ? "bg-rose-600 text-white" : "border-zinc-700 text-zinc-300")}
                      onClick={(e) => { e.stopPropagation(); handleContentModeSelect('mature'); }}
                    >
                      {contentMode === 'mature' ? "Selected" : "Select Mature 18+"}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Multi-Provider Compatibility Matrix */}
              <div className="mt-8 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-purple-400" />
                    Multi-Provider & Model Compatibility Matrix
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Providers and models vary in their alignment and content policies. Select the model best suited for your intended experience.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Object.entries(PROVIDER_CONTENT_CAPABILITIES).map(([pId, cap]) => (
                    <div key={pId} className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80 space-y-2 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-xs text-white capitalize">{pId === 'custom' ? 'Custom / OpenRouter' : pId}</span>
                          <span className={cn(
                            "text-[9px] font-bold px-2 py-0.5 rounded-full border",
                            cap.matureSupport === 'full' 
                              ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                              : cap.matureSupport === 'permissive'
                              ? "bg-purple-500/20 text-purple-300 border-purple-500/40"
                              : cap.matureSupport === 'moderate'
                              ? "bg-blue-500/20 text-blue-300 border-blue-500/40"
                              : "bg-zinc-800 text-zinc-400 border-zinc-700"
                          )}>
                            {cap.matureBadge}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
                          {cap.notes}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-zinc-900 text-[10px] text-zinc-500">
                        <span className="font-medium text-zinc-400">Best models: </span>
                        <span className="font-mono text-zinc-300">{cap.recommendedModels.slice(0, 2).join(", ")}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Custom Directives / Tone Instructions */}
              <div className="mt-8 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-purple-400" />
                    Custom Directives & Boundaries for Sierra
                  </label>
                  <span className="text-[11px] text-zinc-500">Persists across sessions</span>
                </div>
                <textarea
                  value={customDirectives}
                  onChange={(e) => setCustomDirectives(e.target.value)}
                  placeholder="Add custom preferences, nicknames, intimacy pacing, or specific topics for Sierra to incorporate into her conversation..."
                  className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl p-3 text-xs focus:ring-1 focus:ring-purple-500 focus:outline-none min-h-[90px] resize-y font-sans"
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSaveCustomDirectives}
                    className="bg-purple-600 hover:bg-purple-500 text-white text-xs h-8 px-4 rounded-lg"
                  >
                    Save Custom Directives
                  </Button>
                </div>
              </div>

              {/* Local On-Device Memory & Backup (JSON Export / Import) */}
              <div className="mt-8 p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                      Local On-Device Memory &amp; Backup (JSON)
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Short per-conversation summaries ({summariesCount}/{MAX_CONVERSATION_SUMMARIES} stored) and chat history are kept strictly on-device. Export a JSON backup before uninstalling or switching devices.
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
                      className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-9 px-3.5 rounded-xl gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-purple-400" />
                      Export Backup
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => backupFileInputRef.current?.click()}
                      className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-9 px-3.5 rounded-xl gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5 text-emerald-400" />
                      Import Backup
                    </Button>
                  </div>
                </div>
              </div>

              {/* Privacy & Confidentiality Guarantee */}
              <div className="mt-6 p-4 rounded-xl bg-purple-950/20 border border-purple-800/30 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center shrink-0 text-purple-300 mt-0.5">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-purple-200">
                    Privacy, Security & Zero Credential Exposure
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    All chat conversations, mature discussions, and custom directives are protected under your private session. Your API keys and provider credentials are securely managed on the server or on-device persistent storage and never exposed in client bundles, public repositories, or client-side telemetry.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        ) : (
          /* Live Voice & Audio Tab */
          <div className="space-y-6" data-tick={voiceSettingsTick}>
            {/* 1. Persona Card */}
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-purple-400" />
                    Companion Identity &amp; Persona
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    Shared companion identity (Sierra / Tyler), 5-persona lineup, content mode (SFW / 18+ Mature), and custom directives. Voice is configured independently below.
                  </CardDescription>
                  <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300">
                    <span>{IDENTITIES[getActiveIdentity()]?.avatar}</span>
                    <span className="font-bold text-indigo-300">{IDENTITIES[getActiveIdentity()]?.name}</span>
                    <span className="text-zinc-500">•</span>
                    <span className="font-semibold text-purple-300">{UNIFIED_PERSONAS[getActivePersonaId()]?.name}</span>
                  </div>
                </div>
                <Button
                  onClick={() => setActiveModalMode('persona')}
                  className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  Manage Persona
                </Button>
              </div>
            </Card>

            {/* 2. Live Voice Section (Gemini Live only) */}
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Radio className="w-5 h-5 text-indigo-400" />
                    Live Voice
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    Gemini Live real-time audio session settings (prebuilt voice, accent, and vocal tone). Independent from Text Chat Voice.
                  </CardDescription>
                  {(() => {
                    const liveCfg = getLiveVoiceConfig();
                    return (
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-indigo-300 font-semibold">
                          Voice: {liveCfg.voiceId}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Accent: {liveCfg.accent || 'Default (Neutral)'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Tone: {liveCfg.tone || 'Natural'}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <Button
                  onClick={() => setActiveModalMode('live-voice')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  Live Voice Settings
                </Button>
              </div>

              {/* Audio Output Mode Toggle (Speaker vs Headphones) */}
              <div className="mt-4 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                    Audio Output Mode
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Speaker mode protects against self-voice echo interruptions. Switch to Headphones for ultra-fast barge-in.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 p-1 bg-zinc-950 border border-zinc-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => handleSaveAudioOutputMode('speaker')}
                    className={cn(
                      "px-3 py-1 text-xs font-medium rounded-lg transition-all",
                      audioOutputMode === 'speaker'
                        ? "bg-purple-600 text-white shadow-sm"
                        : "text-zinc-400 hover:text-white"
                    )}
                  >
                    Speaker (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveAudioOutputMode('headphones')}
                    className={cn(
                      "px-3 py-1 text-xs font-medium rounded-lg transition-all",
                      audioOutputMode === 'headphones'
                        ? "bg-purple-600 text-white shadow-sm"
                        : "text-zinc-400 hover:text-white"
                    )}
                  >
                    Headphones
                  </button>
                </div>
              </div>

              {/* Live Voice Model & Custom Model Override (Bound to shared sierra_live_voice_model & sierra_live_voice_custom_model) */}
              <div className="mt-4 pt-4 border-t border-zinc-800/80 space-y-3" data-testid="settings-live-voice-model-section">
                <div>
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    Live Voice Model &amp; Custom Override
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Synced with the Live tab. Custom model override takes priority when filled. Default: <code className="text-zinc-300">{DEFAULT_LIVE_MODEL}</code>.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Live Voice Model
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
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Custom Live Model Override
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
                      className="bg-zinc-950 border-zinc-800 text-zinc-100 rounded-xl h-10 text-xs font-mono"
                    />
                    <p className="text-[10px] text-zinc-500 mt-1">
                      {liveVoiceCustomModel.trim() ? (
                        <span className="text-purple-400 font-medium">
                          Active custom override: &quot;{liveVoiceCustomModel.trim()}&quot;
                        </span>
                      ) : (
                        'Optional custom Live model ID. Overrides dropdown when filled.'
                      )}
                    </p>
                  </div>
                </div>
                {isGeminiLiveExtendedThinkingModel(liveVoiceCustomModel.trim() || liveVoiceModel) && (
                  <div className="pt-1">
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      Thinking Level (Extended Thinking)
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {VALID_THINKING_LEVELS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            const validated = setGeminiThinkingLevel(lvl);
                            setThinkingLevel(validated);
                          }}
                          className={cn(
                            'py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider border transition-all',
                            thinkingLevel === lvl
                              ? 'bg-purple-600/30 border-purple-500 text-purple-200'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>

            {/* 3. Text Chat Voice Section */}
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Volume2 className="w-5 h-5 text-indigo-400" />
                    Text Chat Voice
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    These only affect spoken replies in the Chat tab. Live voice uses its own settings.
                  </CardDescription>
                  {(() => {
                    const chatCfg = getChatVoiceConfig();
                    const vEntry = OPEN_VOICE_POOL.find((v) => v.id === chatCfg.voiceId);
                    return (
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-indigo-300 font-semibold">
                          Provider: {chatCfg.provider === 'openrouter' ? 'OpenRouter Voice (HeyGen)' : 'Native Device TTS'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Voice: {vEntry?.name || chatCfg.voiceId}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Accent: {chatCfg.accent || 'Default (Neutral)'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Tone: {chatCfg.tone || 'Natural'}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <Button
                  onClick={() => setActiveModalMode('chat-voice')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  Chat Voice Settings
                </Button>
              </div>

              <div className="mt-6 pt-5 border-t border-zinc-800 space-y-5">
                {/* Spoken-reply On/Off Toggle & Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                  <div>
                    <h4 className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                      Spoken Replies in Chat Tab
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Automatically speak replies aloud in the Text Chat tab.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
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
                      className={cn(
                        'text-xs h-8 px-3 rounded-lg',
                        chatSpeechEnabled ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'border-zinc-700 text-zinc-300'
                      )}
                    >
                      {chatSpeechEnabled ? 'Spoken Replies: ON' : 'Spoken Replies: OFF'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const id = getActiveIdentity();
                        const pId = getActivePersonaId();
                        const chatCfg = getChatVoiceConfig(pId, id);
                        const idName = id === 'tyler' ? 'Tyler' : 'Sierra';
                        const { testVoicePlayback } = await import('../lib/ttsService');
                        await testVoicePlayback(
                          chatCfg.voiceId,
                          `Hello! This is ${idName} speaking with ${chatCfg.voiceId} at speed ${ttsRate} and pitch ${ttsPitch}.`,
                          id,
                          pId,
                          {
                            provider: chatCfg.provider,
                            speed: ttsRate,
                            pitch: ttsPitch,
                            accent: chatCfg.accent,
                            tone: chatCfg.tone,
                          }
                        );
                      }}
                      className="border-zinc-700 hover:bg-zinc-800 text-xs text-zinc-200 h-8"
                    >
                      Test Voice
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const defaults = resetTtsSlidersToDefault();
                        setTtsPitchState(defaults.pitch);
                        setTtsRateState(defaults.rate);
                        toast.success('Pitch and speed reset to default (1.0x)');
                      }}
                      className="border-zinc-700 hover:bg-zinc-800 text-xs text-zinc-300 h-8"
                    >
                      Reset to default
                    </Button>
                  </div>
                </div>

                {/* Pitch Slider */}
                <div className="space-y-2 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-zinc-300">Pitch (Text Chat Voice)</span>
                    <span className="font-mono text-indigo-400">{ttsPitch.toFixed(2)}x</span>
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
                    className="w-full accent-indigo-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-zinc-500">
                    <span>Lower (0.5x)</span>
                    <span>Default (1.0x)</span>
                    <span>Higher (1.8x)</span>
                  </div>
                </div>

                {/* Speed / Rate Slider */}
                <div className="space-y-2 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-zinc-300">Speed / Rate (Text Chat Voice)</span>
                    <span className="font-mono text-indigo-400">{ttsRate.toFixed(2)}x</span>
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
                    className="w-full accent-indigo-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-zinc-500">
                    <span>Slower (0.6x)</span>
                    <span>Default (1.0x)</span>
                    <span>Faster (1.8x)</span>
                  </div>
                </div>

                {/* OpenRouter Text-to-Speech API Key Field */}
                <div className="space-y-3 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5 text-purple-400" />
                        OpenRouter API Key (Text-to-Speech Voice)
                      </span>
                      <p className="text-[10px] text-zinc-400 mt-0.5">
                        Used for high-fidelity HeyGen voice synthesis ({OPENROUTER_TTS_MODEL}). Stored locally on this device.
                      </p>
                    </div>
                    {openRouterKey ? (
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium">
                        <Check className="w-3 h-3" /> Key Saved
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500">
                        Optional (falls back to native TTS)
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showOpenRouterKey ? 'text' : 'password'}
                        value={openRouterKey}
                        onChange={(e) => setOpenRouterKey(e.target.value)}
                        placeholder="sk-or-v1-... (leave blank to use build-time secret if available)"
                        className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-10 pr-10 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOpenRouterKey(!showOpenRouterKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                      >
                        {showOpenRouterKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <Button
                      size="sm"
                      onClick={handleSaveOpenRouterKey}
                      className="bg-purple-600 hover:bg-purple-500 text-white text-xs h-10 px-4 rounded-xl"
                    >
                      Save Key
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            {/* 4. Background Live Voice Section (Part 1 - Opt-in, Default OFF) */}
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-emerald-400" />
                    Keep Live voice running in the background
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    Keep talking with Sierra or Tyler while you switch tabs, open other Android apps, or turn off your screen. Uses an Android foreground service with an ongoing &quot;Sierra Live is active&quot; notification and Stop button.
                  </CardDescription>
                </div>
                <Button
                  data-testid="toggle-background-live-btn"
                  onClick={handleToggleBackgroundLive}
                  variant={bgLiveEnabled ? 'default' : 'outline'}
                  className={cn(
                    'text-xs font-semibold px-4 py-2 rounded-xl h-9',
                    bgLiveEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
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
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-400" />
                    Wake word
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    Lightweight on-device wake word listener inside the foreground service (&quot;Listening for wake word&quot;). Audio is processed locally and never leaves your phone until the wake word is detected. Only one identity listener runs at a time (currently <strong className="text-indigo-300">{getActiveIdentity() === 'tyler' ? 'Tyler' : 'Sierra'}</strong>).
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
                        : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    )}
                  >
                    {wakeWordEnabled ? 'Wake Word: ON' : 'Wake Word: OFF (Default)'}
                  </Button>
                </div>
              </div>

              {/* Engine Selection */}
              <div className="space-y-2 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                <label className="text-xs font-bold text-zinc-300 uppercase tracking-wider block">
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
                        ? 'bg-indigo-950/30 border-indigo-500/50 text-white'
                        : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Picovoice Porcupine (.ppn)</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                        Default • Low Battery
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">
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
                        : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Android SpeechRecognizer Fallback</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">
                        experimental, uses more battery
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Matches &quot;Sierra&quot; / &quot;Hey Sierra&quot; or &quot;Tyler&quot; / &quot;Hey Tyler&quot; without a .ppn file. Experimental, uses more battery.
                    </p>
                  </div>
                </div>
              </div>

              {/* Picovoice Porcupine Configuration (AccessKey + .ppn per Identity) */}
              {wakeWordEngine === 'porcupine' && (
                <div className="space-y-4 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5 text-indigo-400" />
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
                          className="bg-zinc-900 border-zinc-800 text-white rounded-xl h-10 pr-10 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPorcupineKey(!showPorcupineKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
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
                        className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs h-10 px-4 rounded-xl"
                      >
                        Save AccessKey
                      </Button>
                    </div>
                  </div>

                  {/* Per-identity .ppn keyword file imports */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-zinc-800/80">
                    {/* Sierra .ppn */}
                    <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>✨ Sierra Keyword (.ppn)</span>
                          {getActiveIdentity() === 'sierra' && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 rounded">Active Identity</span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate mt-0.5">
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
                        className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-8 px-3 rounded-lg shrink-0"
                      >
                        <Upload className="w-3 h-3 mr-1.5 text-indigo-400" />
                        Import .ppn
                      </Button>
                    </div>

                    {/* Tyler .ppn */}
                    <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>⚡ Tyler Keyword (.ppn)</span>
                          {getActiveIdentity() === 'tyler' && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 rounded">Active Identity</span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate mt-0.5">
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
                        className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-8 px-3 rounded-lg shrink-0"
                      >
                        <Upload className="w-3 h-3 mr-1.5 text-indigo-400" />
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

            {/* 6. Default Android Assistant Section (Part 3 - Opt-in, Default OFF) */}
            <Card className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Cpu className="w-5 h-5 text-purple-400" />
                    Default Android Assistant
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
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
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700'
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
                    className={cn(
                      'text-xs font-semibold px-3.5 py-2 rounded-xl h-9',
                      assistantModeEnabled
                        ? 'bg-purple-600 hover:bg-purple-500 text-white'
                        : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    )}
                  >
                    {assistantModeEnabled ? 'Assistant Mode: ON' : 'Assistant Mode: OFF'}
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-zinc-200">
                    Choose OmniAgent / Sierra in Android System Settings
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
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
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold h-9 px-4 rounded-xl shrink-0"
                >
                  Set Sierra as default assistant
                </Button>
              </div>
            </Card>

            {/* 6B. Android Device Control & Permissions Section (Tasks 3 & 4) */}
            <Card
              data-testid="device-control-settings-card"
              className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-indigo-400" />
                    Android Device Control &amp; Permissions
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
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
                  className="border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs h-8 px-3 rounded-xl"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh Status
                </Button>
              </div>

              {/* Single Toggle: "Let Sierra read my messages and call log" (on by default once permissions are granted) */}
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
                    <span>Let Sierra read my messages and call log</span>
                    <span
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border font-medium',
                        deviceCaps.readMessagesAndCallLogEnabled
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                      )}
                    >
                      {deviceCaps.readMessagesAndCallLogEnabled ? 'ON (Default)' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Allows Sierra to read your incoming SMS messages (<code className="text-zinc-300">read_messages</code>) and recent phone call history (<code className="text-zinc-300">read_call_log</code>) aloud when you ask. Switch this off at any time without revoking Android system permissions.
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
                    className={cn(
                      'text-xs font-semibold h-8 px-3 rounded-xl',
                      deviceCaps.readMessagesAndCallLogEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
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
                            className="border-indigo-500/40 bg-indigo-950/30 hover:bg-indigo-900/40 text-indigo-200 text-[10px] h-7 px-2.5 rounded-lg shrink-0"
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
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
                    <span>Direct SMS Sending (SEND_SMS Permission)</span>
                    <span
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border font-medium',
                        deviceCaps.directSmsEnabled
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                      )}
                    >
                      {deviceCaps.directSmsEnabled ? 'Direct SMS: ON' : 'Default: Pre-fill SMS App'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    By default, <code className="text-zinc-300">send_text</code> opens your default messaging app with the recipient and message pre-filled so you can press send yourself. Turn this on to allow sending SMS directly via Android <code className="text-zinc-300">SmsManager</code> after verbal confirmation.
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
                      'text-xs font-semibold h-8 px-3 rounded-xl',
                      deviceCaps.directSmsEnabled
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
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
                      className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{cap.label}</span>
                          <code className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-purple-300 font-mono">
                            {cap.id}
                          </code>
                          {cap.requiresConfirmation ? (
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                              Confirmation Required
                            </span>
                          ) : (
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700 font-medium">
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
                        <p className="text-[11px] text-zinc-400 leading-relaxed">{cap.description}</p>
                        <p className="text-[10px] text-zinc-500 leading-relaxed">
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
                            className="border-indigo-500/40 bg-indigo-950/30 hover:bg-indigo-900/40 text-indigo-200 text-[11px] h-8 px-3 rounded-lg"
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
                          className={cn(
                            'text-[11px] font-semibold h-8 px-3 rounded-lg',
                            isEnabled
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'border-zinc-700 text-zinc-400 hover:bg-zinc-800'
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

            {/* 6a. Local (on-phone) Offline Live Voice Section */}
            <LocalVoiceSettingsCard />

            {/* 6b. Unified Email Layer (Gmail, Outlook, Yahoo — Android Keystore Encrypted) */}
            <Card
              data-testid="email-accounts-settings-card"
              className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
                    <Lock className="w-5 h-5 text-emerald-400" />
                    Unified Email Layer (Gmail, Outlook, Yahoo)
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    100% on-device email access across Gmail (REST OAuth), Outlook (Microsoft Graph OAuth), and Yahoo (SSL IMAP/SMTP App Password). OAuth tokens and Yahoo app passwords are stored strictly in Android Keystore encrypted storage—never in localStorage and never logged.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowEmailSetupGuides(!showEmailSetupGuides)}
                  className="border-zinc-700 hover:bg-zinc-800 text-xs text-zinc-200 h-8 rounded-xl"
                >
                  {showEmailSetupGuides ? 'Hide OAuth & Yahoo Setup Steps' : 'Show OAuth & Yahoo Setup Steps'}
                </Button>
              </div>

              {showEmailSetupGuides && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs">
                  {(['gmail', 'outlook', 'yahoo'] as const).map((prov) => {
                    const guide = EMAIL_PROVIDER_SETUP_GUIDES[prov];
                    return (
                      <div key={prov} className="space-y-2 p-3 rounded-lg bg-zinc-900/70 border border-zinc-800">
                        <div className="font-bold text-zinc-100">{guide.title}</div>
                        <ul className="space-y-1 text-[11px] text-zinc-400 leading-relaxed">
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
                <div className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                  Connected Accounts ({emailAccounts.length})
                </div>
                {emailAccounts.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-zinc-950/60 border border-zinc-800 rounded-xl p-3">
                    No email accounts connected yet. Connect Gmail, Outlook, or Yahoo below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {emailAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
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
                      className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold h-8 px-3.5 rounded-lg"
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
                      className="border-purple-500/40 text-purple-200 hover:bg-purple-950/40 text-xs h-8 rounded-lg"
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
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold h-8 px-3.5 rounded-lg"
                  >
                    Save Account to Keystore
                  </Button>
                </div>
              </div>

              {/* Email Actions Enable/Disable Toggles */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                  Unified Email Actions (All Live &amp; Text Models)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {EMAIL_TOOL_NAMES.map((toolName: EmailActionName) => {
                    const enabled = emailToolsEnabled[toolName] !== false;
                    const needsConfirm = toolName === 'email_send' || toolName === 'email_delete';
                    return (
                      <div
                        key={toolName}
                        className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-mono font-semibold text-white">{toolName}</div>
                          <div className="text-[10px] text-zinc-400">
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
                          className={cn(
                            'text-[10px] h-7 px-2.5 rounded-lg',
                            enabled ? 'bg-emerald-600 text-white' : 'border-zinc-700 text-zinc-400'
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

            {/* 7. Plain-Language Privacy & Listening Explanation (Part 4) */}
            <Card
              data-testid="voice-privacy-explanation-card"
              className="bg-zinc-900/60 border-zinc-800 shadow-xl rounded-2xl p-6"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400 mt-0.5">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                  <h4 className="text-sm font-bold text-white">
                    How Listening &amp; Privacy Work (Plain Summary)
                  </h4>
                  <ul className="list-disc list-inside space-y-1.5 text-[11px] text-zinc-400">
                    <li>
                      <strong className="text-zinc-200">Everything is OFF by default:</strong> Background Live voice, Wake word, and Android Assistant mode are strictly opt-in.
                    </li>
                    <li>
                      <strong className="text-zinc-200">Wake word mode (&quot;Listening for wake word&quot;):</strong> Only listens locally on your device for the wake word (&quot;Sierra&quot; or &quot;Tyler&quot;). <strong>No audio leaves your phone</strong> during wake-word listening until the wake word is detected and a Live session starts.
                    </li>
                    <li>
                      <strong className="text-zinc-200">Active Live session (&quot;Sierra Live is active&quot;):</strong> Audio is streamed to the Gemini Live API only while a Live session is running. When Background Live is enabled, an ongoing notification with a one-tap <strong>Stop</strong> button is always shown whenever the microphone is live.
                    </li>
                    <li>
                      <strong className="text-zinc-200">Default Android Assistant:</strong> Never listens in the background on its own — it only starts a Live session when you invoke the Android system assistant gesture.
                    </li>
                    <li>
                      <strong className="text-zinc-200">How to turn each off:</strong> Toggle off <em>Keep Live voice running in the background</em> or <em>Wake word</em> above, tap <strong>Stop</strong> in the Android notification at any time, or change your Default digital assistant in Android Settings.
                    </li>
                  </ul>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      <PersonaVoiceModal
        isOpen={activeModalMode !== null}
        mode={activeModalMode || 'persona'}
        onClose={() => setActiveModalMode(null)}
        onChanged={() => {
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

