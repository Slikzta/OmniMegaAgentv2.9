import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Check, Volume2, Sparkles, Filter, AlertCircle, Loader2 } from 'lucide-react';
import {
  CompanionIdentity,
  IDENTITIES,
  PersonaId,
  UNIFIED_PERSONAS,
  VoiceOption,
  GEMINI_LIVE_VOICES,
  getActiveIdentity,
  setActiveIdentity,
  getActivePersonaId,
  setActivePersonaId,
  getVoiceForPersona,
  setVoiceForPersona,
  SierraVoiceProvider,
  getSelectedVoiceProvider,
  setSelectedVoiceProvider,
  OPENROUTER_TTS_MODEL,
} from '../lib/persona';
import {
  fetchAvailableDeviceVoices,
  probeVoice,
  testVoicePlayback,
  stopSpeaking,
} from '../lib/ttsService';

interface PersonaVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onChanged?: (identity: CompanionIdentity, personaId: PersonaId, voiceId: string) => void;
}

export const PersonaVoiceModal: React.FC<PersonaVoiceModalProps> = ({
  isOpen,
  onClose,
  onChanged,
}) => {
  const [selectedIdentity, setSelectedIdentity] = useState<CompanionIdentity>(getActiveIdentity());
  const [selectedPersonaId, setSelectedPersonaId] = useState<PersonaId>(getActivePersonaId());
  const [currentVoiceId, setCurrentVoiceId] = useState<string>(
    getVoiceForPersona(getActivePersonaId(), getActiveIdentity())
  );

  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>(GEMINI_LIVE_VOICES);
  const [isLoadingVoices, setIsLoadingVoices] = useState(false);
  const [probingVoiceId, setProbingVoiceId] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // Voice Provider: Native TTS vs OpenRouter Voice (for text-chat replies)
  const [voiceProvider, setVoiceProviderState] = useState<SierraVoiceProvider>(getSelectedVoiceProvider());

  // Filters
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>('all');
  const [toneFilter, setToneFilter] = useState<string>('all');
  const [accentFilter, setAccentFilter] = useState<string>('all');

  // Discover real device voices on open
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    setIsLoadingVoices(true);
    setVoiceNotice(null);

    fetchAvailableDeviceVoices()
      .then((voices) => {
        if (!mounted) return;
        setAvailableVoices(voices);
        setIsLoadingVoices(false);
      })
      .catch(() => {
        if (!mounted) return;
        setIsLoadingVoices(false);
      });

    return () => {
      mounted = false;
      stopSpeaking();
    };
  }, [isOpen]);

  // Update voice state whenever identity changes
  const handleIdentityChange = (newIdentity: CompanionIdentity) => {
    setSelectedIdentity(newIdentity);
    setActiveIdentity(newIdentity);
    const voiceForNewId = getVoiceForPersona(selectedPersonaId, newIdentity);
    setCurrentVoiceId(voiceForNewId);
    setVoiceNotice(null);
    onChanged?.(newIdentity, selectedPersonaId, voiceForNewId);
  };

  const handlePersonaSelect = (personaId: PersonaId) => {
    setSelectedPersonaId(personaId);
    setActivePersonaId(personaId);
    const voice = getVoiceForPersona(personaId, selectedIdentity);
    setCurrentVoiceId(voice);
    setVoiceNotice(null);
    onChanged?.(selectedIdentity, personaId, voice);
  };

  // Lazy probe when selecting a voice
  const handleVoiceSelect = useCallback(async (voice: VoiceOption) => {
    setCurrentVoiceId(voice.id);
    setVoiceForPersona(selectedPersonaId, selectedIdentity, voice.id);
    onChanged?.(selectedIdentity, selectedPersonaId, voice.id);

    // Run lazy probe on selection
    setProbingVoiceId(voice.id);
    const res = await probeVoice(voice);
    setProbingVoiceId(null);

    if (!res.ok) {
      setVoiceNotice(`"${voice.name}" is currently unavailable on this device (${res.error || 'Playback error'}). A fallback voice will be used.`);
    } else {
      setVoiceNotice(null);
    }
  }, [selectedPersonaId, selectedIdentity, onChanged]);

  const handleTestVoice = async (voice: VoiceOption) => {
    if (previewingVoiceId === voice.id) {
      await stopSpeaking();
      setPreviewingVoiceId(null);
      return;
    }

    setPreviewingVoiceId(voice.id);
    setVoiceNotice(null);

    // Run probe first
    const probeRes = await probeVoice(voice);
    if (!probeRes.ok) {
      setVoiceNotice(`"${voice.name}" failed verification: ${probeRes.error || 'Device synthesis unavailable'}`);
      setPreviewingVoiceId(null);
      return;
    }

    const identityName = selectedIdentity === 'tyler' ? 'Tyler' : 'Sierra';
    const sampleText = `Hi, I'm ${identityName}. I'm ready to talk with you in the ${UNIFIED_PERSONAS[selectedPersonaId]?.name || 'Classy'} style.`;
    
    const playRes = await testVoicePlayback(voice.id, sampleText, selectedIdentity, selectedPersonaId);
    setPreviewingVoiceId(null);

    if (!playRes.ok) {
      setVoiceNotice(`Playback error on "${voice.name}": ${playRes.error || 'Synthesis error'}`);
    }
  };

  // Currently selected voice object
  const activeVoiceOption = useMemo(() => {
    return availableVoices.find((v) => v.id === currentVoiceId) || availableVoices[0];
  }, [availableVoices, currentVoiceId]);

  // Available metadata tones across voices (only from metadata)
  const allTones = useMemo(() => {
    const set = new Set<string>();
    availableVoices.forEach((v) => {
      if (v.tone) set.add(v.tone);
    });
    return Array.from(set);
  }, [availableVoices]);

  // Available accents (strictly derived from real locales)
  const allAccents = useMemo(() => {
    const set = new Set<string>();
    availableVoices.forEach((v) => {
      if (!v.isLiveVoice && v.accent) set.add(v.accent);
    });
    return Array.from(set);
  }, [availableVoices]);

  // Filtered voice list
  const filteredVoices = useMemo(() => {
    return availableVoices.filter((voice) => {
      if (genderFilter !== 'all' && voice.gender !== genderFilter) return false;
      if (toneFilter !== 'all' && voice.tone !== toneFilter) return false;
      if (accentFilter !== 'all') {
        if (!voice.accent || voice.accent !== accentFilter) return false;
      }
      return true;
    });
  }, [availableVoices, genderFilter, toneFilter, accentFilter]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl max-h-[92dvh] h-[92dvh] flex flex-col shadow-2xl overflow-hidden select-none"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {/* FIXED HEADER: Identity Quick Toggle & Title */}
        <div className="flex-shrink-0 px-4 py-3 border-b border-zinc-800 bg-zinc-900/95 sticky top-0 z-10 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Companion Identity & Voice</h2>
            </div>
            <button
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Identity Quick Switch */}
          <div className="grid grid-cols-2 gap-2 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
            {(['sierra', 'tyler'] as CompanionIdentity[]).map((idKey) => {
              const config = IDENTITIES[idKey];
              const isSelected = selectedIdentity === idKey;
              return (
                <button
                  key={idKey}
                  type="button"
                  onClick={() => handleIdentityChange(idKey)}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  <span className="text-sm">{config.avatar}</span>
                  <span>{config.name}</span>
                  <span className="text-[10px] opacity-75">({config.gender})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* VERTICALLY SCROLLABLE MIDDLE AREA */}
        <div
          className="flex-1 overflow-y-auto p-4 space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Persona Selection */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Select Persona
            </label>
            <div className="grid grid-cols-1 gap-2">
              {(Object.keys(UNIFIED_PERSONAS) as PersonaId[]).map((pId) => {
                const persona = UNIFIED_PERSONAS[pId];
                const isSelected = selectedPersonaId === pId;
                return (
                  <div
                    key={pId}
                    onClick={() => handlePersonaSelect(pId)}
                    className={`p-3 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                      isSelected
                        ? 'bg-indigo-950/40 border-indigo-500/80 text-white shadow-sm'
                        : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-300'
                    }`}
                  >
                    <span className="text-xl mt-0.5">{persona.avatar}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs">{persona.name}</span>
                        {isSelected && (
                          <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-1.5 py-0.2 rounded-full flex items-center gap-1 font-medium">
                            <Check className="w-2.5 h-2.5" /> Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-1">{persona.tagline}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Text-Chat Voice Provider Selection */}
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Text Chat Voice Provider
              </label>
              <span className="text-[10px] text-zinc-500">Applies to text-chat replies</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setVoiceProviderState('native');
                  setSelectedVoiceProvider('native');
                }}
                className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  voiceProvider === 'native'
                    ? 'bg-indigo-950/40 border-indigo-500 text-white shadow-sm'
                    : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">Native TTS</span>
                  {voiceProvider === 'native' && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                </div>
                <p className="text-[10px] text-zinc-400 mt-1">Device &amp; System Voices</p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setVoiceProviderState('openrouter');
                  setSelectedVoiceProvider('openrouter');
                }}
                className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  voiceProvider === 'openrouter'
                    ? 'bg-purple-950/40 border-purple-500 text-white shadow-sm'
                    : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">OpenRouter Voice</span>
                  {voiceProvider === 'openrouter' && <Check className="w-3.5 h-3.5 text-purple-400" />}
                </div>
                <p className="text-[10px] text-zinc-400 mt-1 font-mono truncate">{OPENROUTER_TTS_MODEL.split('/')[1] || 'HeyGen'}</p>
              </button>
            </div>
          </div>

          {/* Real Voice Catalog Section */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-800">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Voice Selection
                </label>
                <p className="text-[10px] text-zinc-500">
                  Assigned for {IDENTITIES[selectedIdentity].name} ({UNIFIED_PERSONAS[selectedPersonaId]?.name})
                </p>
              </div>
              {isLoadingVoices && (
                <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                  <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />
                  <span>Scanning device...</span>
                </div>
              )}
            </div>

            {/* Filter Chips: Gender, Tone, Accent */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-zinc-500 flex items-center gap-1 mr-1">
                  <Filter className="w-2.5 h-2.5" /> Gender:
                </span>
                {(['all', 'female', 'male'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenderFilter(g)}
                    className={`px-2 py-0.5 rounded-full text-[10px] transition capitalize ${
                      genderFilter === g
                        ? 'bg-zinc-200 text-zinc-950 font-semibold'
                        : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {allTones.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <span className="text-zinc-500 mr-1">Tone:</span>
                  <button
                    type="button"
                    onClick={() => setToneFilter('all')}
                    className={`px-2 py-0.5 rounded-full text-[10px] transition ${
                      toneFilter === 'all'
                        ? 'bg-zinc-200 text-zinc-950 font-semibold'
                        : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    All
                  </button>
                  {allTones.map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setToneFilter(tone)}
                      className={`px-2 py-0.5 rounded-full text-[10px] transition capitalize ${
                        toneFilter === tone
                          ? 'bg-zinc-200 text-zinc-950 font-semibold'
                          : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tone}
                    </button>
                  ))}
                </div>
              )}

              {/* Accent Filter Chips: Hidden when a Gemini Live-only voice is selected */}
              {activeVoiceOption && !activeVoiceOption.isLiveVoice && allAccents.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px] animate-in fade-in">
                  <span className="text-zinc-500 mr-1">Accent:</span>
                  <button
                    type="button"
                    onClick={() => setAccentFilter('all')}
                    className={`px-2 py-0.5 rounded-full text-[10px] transition ${
                      accentFilter === 'all'
                        ? 'bg-zinc-200 text-zinc-950 font-semibold'
                        : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    All
                  </button>
                  {allAccents.map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => setAccentFilter(acc)}
                      className={`px-2 py-0.5 rounded-full text-[10px] transition ${
                        accentFilter === acc
                          ? 'bg-zinc-200 text-zinc-950 font-semibold'
                          : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {acc}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Voice Cards */}
            <div className="grid grid-cols-1 gap-2 pt-1">
              {filteredVoices.map((voice) => {
                const isSelected = currentVoiceId === voice.id;
                const isProbing = probingVoiceId === voice.id;
                const isPreviewing = previewingVoiceId === voice.id;

                return (
                  <div
                    key={voice.id}
                    onClick={() => handleVoiceSelect(voice)}
                    className={`p-2.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'bg-indigo-950/60 border-indigo-500 text-white shadow-sm'
                        : 'bg-zinc-950/40 border-zinc-800 hover:border-zinc-700 text-zinc-300'
                    } ${voice.isUnavailable ? 'opacity-50' : ''}`}
                  >
                    <div className="min-w-0 pr-2 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-xs">
                        <span className="font-semibold text-zinc-100">{voice.name}</span>
                        
                        {voice.isLiveVoice && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-900/60 text-purple-200 border border-purple-700/50 font-semibold">
                            Gemini Live
                          </span>
                        )}

                        {voice.accent && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-indigo-300">
                            {voice.accent}
                          </span>
                        )}

                        {voice.gender && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-300 capitalize">
                            {voice.gender}
                          </span>
                        )}

                        {voice.tone && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 capitalize">
                            {voice.tone}
                          </span>
                        )}

                        {voice.isUnavailable && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-900/60 text-rose-300 border border-rose-700/50 flex items-center gap-1">
                            <AlertCircle className="w-2.5 h-2.5" /> Unavailable
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                        {voice.description || voice.lang}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTestVoice(voice);
                        }}
                        disabled={isPreviewing || isProbing}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
                        title="Preview voice"
                      >
                        {isPreviewing ? (
                          <Volume2 className="w-4 h-4 animate-pulse text-indigo-400" />
                        ) : isProbing ? (
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      {isSelected && <Check className="w-4 h-4 text-indigo-400" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* FIXED FOOTER: Notice, Test Voice & Done */}
        <div className="flex-shrink-0 px-4 py-3 border-t border-zinc-800 bg-zinc-900/95 flex flex-col gap-2">
          {voiceNotice && (
            <div className="flex items-start gap-1.5 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1.5 rounded-lg">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>{voiceNotice}</span>
            </div>
          )}

          <div className="flex items-center justify-between">
            {activeVoiceOption && (
              <button
                type="button"
                onClick={() => handleTestVoice(activeVoiceOption)}
                disabled={previewingVoiceId === activeVoiceOption.id}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
              >
                <Volume2 className={`w-3.5 h-3.5 ${previewingVoiceId === activeVoiceOption.id ? 'animate-pulse text-indigo-400' : ''}`} />
                <span>{previewingVoiceId === activeVoiceOption.id ? 'Testing...' : 'Test Voice'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              className="px-5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm ml-auto"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
