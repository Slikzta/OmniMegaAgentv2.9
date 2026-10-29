import React, { useState, useMemo } from 'react';
import { X, Check, Volume2, Sparkles, Filter } from 'lucide-react';
import {
  CompanionIdentity,
  IDENTITIES,
  PersonaId,
  UNIFIED_PERSONAS,
  OPEN_VOICE_POOL,
  VoiceOption,
  getActiveIdentity,
  setActiveIdentity,
  getActivePersonaId,
  setActivePersonaId,
  getVoiceForPersona,
  setVoiceForPersona,
} from '../lib/persona';
import { speakTextChatReply, stopSpeaking } from '../lib/ttsService';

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

  // Filters for voices
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>('all');
  const [toneFilter, setToneFilter] = useState<string>('all');
  const [accentFilter, setAccentFilter] = useState<string>('all');
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);

  // Update voice state whenever identity or persona changes
  const handleIdentityChange = (newIdentity: CompanionIdentity) => {
    setSelectedIdentity(newIdentity);
    setActiveIdentity(newIdentity);
    const voiceForNewId = getVoiceForPersona(selectedPersonaId, newIdentity);
    setCurrentVoiceId(voiceForNewId);
    onChanged?.(newIdentity, selectedPersonaId, voiceForNewId);
  };

  const handlePersonaSelect = (personaId: PersonaId) => {
    setSelectedPersonaId(personaId);
    setActivePersonaId(personaId);
    const voice = getVoiceForPersona(personaId, selectedIdentity);
    setCurrentVoiceId(voice);
    onChanged?.(selectedIdentity, personaId, voice);
  };

  const handleVoiceSelect = (voiceId: string) => {
    setCurrentVoiceId(voiceId);
    setVoiceForPersona(selectedPersonaId, selectedIdentity, voiceId);
    onChanged?.(selectedIdentity, selectedPersonaId, voiceId);
  };

  const handleTestVoice = async (voice: VoiceOption) => {
    if (previewingVoiceId === voice.id) {
      await stopSpeaking();
      setPreviewingVoiceId(null);
      return;
    }
    setPreviewingVoiceId(voice.id);
    const identityName = selectedIdentity === 'tyler' ? 'Tyler' : 'Sierra';
    await speakTextChatReply(`Hi, I'm ${identityName}. I'm ready to talk with you in the ${UNIFIED_PERSONAS[selectedPersonaId]?.name || 'Classy'} style.`);
    setPreviewingVoiceId(null);
  };

  // Determine currently selected voice option
  const activeVoiceOption = useMemo(() => {
    return OPEN_VOICE_POOL.find((v) => v.id === currentVoiceId);
  }, [currentVoiceId]);

  // Available tones across pool
  const allTones = useMemo(() => {
    const set = new Set<string>();
    OPEN_VOICE_POOL.forEach((v) => set.add(v.tone));
    return Array.from(set);
  }, []);

  // Available accents (only from native TTS voices that have real accents)
  const allAccents = useMemo(() => {
    const set = new Set<string>();
    OPEN_VOICE_POOL.forEach((v) => {
      if (v.accent) set.add(v.accent);
    });
    return Array.from(set);
  }, []);

  // Filtered voice list
  const filteredVoices = useMemo(() => {
    return OPEN_VOICE_POOL.filter((voice) => {
      if (genderFilter !== 'all' && voice.gender !== genderFilter) return false;
      if (toneFilter !== 'all' && voice.tone !== toneFilter) return false;
      if (accentFilter !== 'all') {
        if (!voice.accent || voice.accent !== accentFilter) return false;
      }
      return true;
    });
  }, [genderFilter, toneFilter, accentFilter]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-900/90 sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-semibold text-zinc-100">Persona & Voice</h2>
          </div>
          <button
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Identity Quick Switch: Sierra (Female) vs Tyler (Male) */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Companion Identity
            </label>
            <div className="grid grid-cols-2 gap-2 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
              {(['sierra', 'tyler'] as CompanionIdentity[]).map((idKey) => {
                const config = IDENTITIES[idKey];
                const isSelected = selectedIdentity === idKey;
                return (
                  <button
                    key={idKey}
                    type="button"
                    onClick={() => handleIdentityChange(idKey)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    <span className="text-base">{config.avatar}</span>
                    <span>{config.name}</span>
                    <span className="text-xs opacity-75">({config.gender})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Persona Lineup: Classy, Confident, Dominant, Unhinged, Custom */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Select Persona
            </label>
            <div className="grid grid-cols-1 gap-2.5">
              {(Object.keys(UNIFIED_PERSONAS) as PersonaId[]).map((pId) => {
                const persona = UNIFIED_PERSONAS[pId];
                const isSelected = selectedPersonaId === pId;
                return (
                  <div
                    key={pId}
                    onClick={() => handlePersonaSelect(pId)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start gap-3.5 ${
                      isSelected
                        ? 'bg-indigo-950/40 border-indigo-500/80 text-white shadow-sm'
                        : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-300'
                    }`}
                  >
                    <span className="text-2xl mt-0.5">{persona.avatar}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm">{persona.name}</span>
                        {isSelected && (
                          <span className="text-xs bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium">
                            <Check className="w-3 h-3" /> Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 line-clamp-1">{persona.tagline}</p>
                      <p className="text-[11px] text-zinc-500 mt-1 line-clamp-2">{persona.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Voice Selection Pool */}
          <div className="space-y-3 pt-2 border-t border-zinc-800/80">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Voice Pool
                </label>
                <p className="text-[11px] text-zinc-500">
                  Selected for {IDENTITIES[selectedIdentity].name} ({UNIFIED_PERSONAS[selectedPersonaId]?.name})
                </p>
              </div>
              {activeVoiceOption && (
                <button
                  type="button"
                  onClick={() => handleTestVoice(activeVoiceOption)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
                >
                  <Volume2 className={`w-3.5 h-3.5 ${previewingVoiceId === activeVoiceOption.id ? 'animate-pulse text-indigo-400' : ''}`} />
                  {previewingVoiceId === activeVoiceOption.id ? 'Playing...' : 'Test Voice'}
                </button>
              )}
            </div>

            {/* Filter Chips: Gender & Tone */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-zinc-500 flex items-center gap-1 mr-1">
                  <Filter className="w-3 h-3" /> Gender:
                </span>
                {(['all', 'female', 'male'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenderFilter(g)}
                    className={`px-2.5 py-1 rounded-full text-xs transition capitalize ${
                      genderFilter === g
                        ? 'bg-zinc-200 text-zinc-950 font-medium'
                        : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {/* Tone Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-zinc-500 mr-1">Tone:</span>
                <button
                  type="button"
                  onClick={() => setToneFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-xs transition ${
                    toneFilter === 'all'
                      ? 'bg-zinc-200 text-zinc-950 font-medium'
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
                    className={`px-2.5 py-1 rounded-full text-xs transition capitalize ${
                      toneFilter === tone
                        ? 'bg-zinc-200 text-zinc-950 font-medium'
                        : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tone}
                  </button>
                ))}
              </div>

              {/* Accent Filter Chips: Hidden when a Gemini Live-only voice is selected */}
              {activeVoiceOption && !activeVoiceOption.isLiveVoice && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs animate-in fade-in duration-150">
                  <span className="text-zinc-500 mr-1">Accent:</span>
                  <button
                    type="button"
                    onClick={() => setAccentFilter('all')}
                    className={`px-2.5 py-1 rounded-full text-xs transition ${
                      accentFilter === 'all'
                        ? 'bg-zinc-200 text-zinc-950 font-medium'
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
                      className={`px-2.5 py-1 rounded-full text-xs transition ${
                        accentFilter === acc
                          ? 'bg-zinc-200 text-zinc-950 font-medium'
                          : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {acc}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Voice List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-56 overflow-y-auto">
              {filteredVoices.map((voice) => {
                const isSelected = currentVoiceId === voice.id;
                return (
                  <div
                    key={voice.id}
                    onClick={() => handleVoiceSelect(voice.id)}
                    className={`p-2.5 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'bg-indigo-950/60 border-indigo-500 text-white font-medium'
                        : 'bg-zinc-950/40 border-zinc-800 hover:border-zinc-700 text-zinc-300'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-zinc-100">{voice.name}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 capitalize">
                          {voice.tone}
                        </span>
                        {voice.accent && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-800 text-indigo-300">
                            {voice.accent}
                          </span>
                        )}
                        {voice.isLiveVoice && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-purple-900/60 text-purple-200 border border-purple-700/50">
                            Live
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">{voice.description}</p>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTestVoice(voice);
                        }}
                        className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                        title="Preview voice"
                      >
                        <Volume2 className={`w-3.5 h-3.5 ${previewingVoiceId === voice.id ? 'animate-pulse text-indigo-400' : ''}`} />
                      </button>
                      {isSelected && <Check className="w-4 h-4 text-indigo-400" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-900/90 flex justify-end">
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
