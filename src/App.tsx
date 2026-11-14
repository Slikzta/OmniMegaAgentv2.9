import React, { useState, useEffect } from 'react';
import Layout from './components/Layout';
import HomeView from './components/HomeView';
import ChatInterface from './components/ChatInterface';
import MediaGenerator from './components/MediaGenerator';
import LiveVoice from './components/LiveVoice';
import SettingsView, { type SettingsSectionId } from './components/Settings';
import { Toaster } from './components/ui/sonner';
import { TooltipProvider } from './components/ui/tooltip';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { toast } from 'sonner';

import ErrorBoundary from './components/ErrorBoundary';
import { UIProvider } from './contexts/UIContext';
import { ActionConfirmDialog } from './components/ActionConfirmDialog';
import { hydratePersistentStateFromNative } from './config/models';
import { auditDevicePermissionsOnLaunch } from './lib/deviceControl';
import { applyThemeAccentCssVars } from './lib/themeStore';
import {
  isBackgroundLiveEnabled,
  isWakeWordEnabled,
  getActiveIdentity,
} from './lib/persona';
import {
  SierraBackgroundVoice,
  subscribeWakeWordDetected,
  subscribeBackgroundLiveStatus,
  getBackgroundLiveSessionStatus,
  startWakeWordListener,
} from './lib/backgroundVoiceService';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [createInitialMode, setCreateInitialMode] = useState<'image' | 'video'>('image');
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('keys');
  const [liveAutoStartTrigger, setLiveAutoStartTrigger] = useState(0);
  const [bgLiveStatus, setBgLiveStatus] = useState(() => getBackgroundLiveSessionStatus());

  const handleOpenSettings = (section?: SettingsSectionId) => {
    if (section) {
      setSettingsSection(section);
    }
    setActiveTab('settings');
  };

  const handleNavigateTab = (tab: string) => {
    if (tab === 'image') {
      setCreateInitialMode('image');
      setActiveTab('create');
      return;
    }
    if (tab === 'video') {
      setCreateInitialMode('video');
      setActiveTab('create');
      return;
    }
    if (tab === 'integrations') {
      setSettingsSection('integrations');
      setActiveTab('settings');
      return;
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    applyThemeAccentCssVars();
    void hydratePersistentStateFromNative();
    void auditDevicePermissionsOnLaunch();
    return subscribeBackgroundLiveStatus(setBgLiveStatus);
  }, []);

  // Start wake word listener on startup if user explicitly enabled it in Settings
  useEffect(() => {
    if (isWakeWordEnabled()) {
      startWakeWordListener(getActiveIdentity()).catch(() => {});
    }
  }, []);

  // Listen for Wake Word detections -> switch to Live tab and auto-start session
  useEffect(() => {
    return subscribeWakeWordDetected((event) => {
      const name = event.identity === 'tyler' ? 'Tyler' : 'Sierra';
      toast.success(`Wake word "${event.keywordLabel}" detected — starting ${name} Live!`);
      setActiveTab('live');
      setLiveAutoStartTrigger((prev) => prev + 1);
    });
  }, []);

  // Listen for Android Default Assistant gesture (both cold-start and already-running)
  useEffect(() => {
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let mounted = true;

    const triggerAssistantSession = () => {
      if (!mounted) return;
      const id = getActiveIdentity();
      const name = id === 'tyler' ? 'Tyler' : 'Sierra';
      toast.info(`Launched via Android Assistant — starting ${name} Live...`);
      setActiveTab('live');
      setLiveAutoStartTrigger((prev) => prev + 1);
    };

    // 1. Check cold-start intent
    SierraBackgroundVoice.consumePendingAssistantLaunch()
      .then((res) => {
        if (res?.launchedAsAssistant) {
          triggerAssistantSession();
        }
      })
      .catch(() => {});

    // 2. Listen for warm/already-running onNewIntent assistant launches
    SierraBackgroundVoice.addListener('onAssistantLaunch', (ev) => {
      if (ev?.launchedAsAssistant) {
        triggerAssistantSession();
      }
    })
      .then((h) => {
        listenerHandle = h;
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (listenerHandle) {
        listenerHandle.remove().catch(() => {});
      }
    };
  }, []);

  const keepLiveMounted =
    activeTab === 'live' ||
    isBackgroundLiveEnabled() ||
    bgLiveStatus.isLiveSessionActive ||
    liveAutoStartTrigger > 0;

  const renderNonLiveContent = () => {
    switch (activeTab) {
      case 'home':
        return <HomeView onNavigateTab={handleNavigateTab} />;
      case 'chat':
        return <ChatInterface onOpenSettings={(sec) => handleOpenSettings(sec || 'chat')} />;
      case 'create':
      case 'image':
      case 'video':
        return <MediaGenerator initialMode={createInitialMode} />;
      case 'integrations':
        return (
          <SettingsView
            initialSection="integrations"
            onNavigateToChat={() => setActiveTab('chat')}
          />
        );
      case 'settings':
        return (
          <SettingsView
            initialSection={settingsSection}
            onNavigateToChat={() => setActiveTab('chat')}
          />
        );
      default:
        return <HomeView onNavigateTab={handleNavigateTab} />;
    }
  };

  return (
    <ErrorBoundary>
      <UIProvider>
        <TooltipProvider>
          <Layout activeTab={activeTab} setActiveTab={handleNavigateTab}>
            {keepLiveMounted && (
              <div
                className={
                  activeTab === 'live'
                    ? 'flex-1 flex flex-col h-full min-h-0 overflow-hidden'
                    : 'hidden'
                }
              >
                <LiveVoice
                  autoStartTrigger={liveAutoStartTrigger}
                  onOpenSettings={(sec) => handleOpenSettings(sec || 'live')}
                />
              </div>
            )}
            {activeTab !== 'live' && renderNonLiveContent()}
          </Layout>
          <ActionConfirmDialog />
          <Toaster position="top-right" theme="dark" />
          <SpeedInsights />
        </TooltipProvider>
      </UIProvider>
    </ErrorBoundary>
  );
}
