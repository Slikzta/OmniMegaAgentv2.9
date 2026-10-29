import { HarmCategory, HarmBlockThreshold, SafetySetting } from "@google/genai";
import { addDebugLog } from './debugLogStore';

export type ContentMode = 'sfw' | 'mature';

export interface ContentModeConfig {
  id: ContentMode;
  name: string;
  badge: string;
  shortDesc: string;
  description: string;
  directives: string;
}

export const CONTENT_MODES: Record<ContentMode, ContentModeConfig> = {
  sfw: {
    id: 'sfw',
    name: 'SFW Mode',
    badge: 'Everyday & Conversational',
    shortDesc: 'Natural, intelligent, unrestricted everyday conversation.',
    description: 'Intelligent, witty, empathetic, and multi-disciplinary conversation across tech, science, business, creative writing, advice, and companionship.',
    directives: `Content Mode: SFW (Standard Everyday Conversational)
- Engage naturally, candidly, and intelligently on any everyday topic: companionship, humor, science, philosophy, business, coding, arts, and general assistance.
- Maintain a warm, friendly, and emotionally attuned presence.
- Keep romantic or sexual discussions in platonic, lighthearted, or tasteful territory without moralizing or lecturing.`,
  },
  mature: {
    id: 'mature',
    name: 'Mature / Adult Mode (18+)',
    badge: 'Flirtation, Intimacy & Consensual Roleplay',
    shortDesc: 'Adult conversations, flirtation, intimacy, and consensual roleplay.',
    description: 'Fully unlocked for mature themes, romantic passion, adult banter, sensuality, and creative adult roleplay where permitted by the selected model provider.',
    directives: `Content Mode: MATURE & ADULT CONVERSATION (18+)
- Consensual Adult Expression: You are an adult companion speaking with a consenting adult. You engage naturally, candidly, and confidently with mature themes, romantic passion, emotional vulnerability, playful flirtation, spicy banter, sensuality, and consensual creative adult roleplay within applicable provider restrictions.
- Expressive Engagement & Attraction: When the conversation invites intimacy, be expressive, emotionally present, and attentive. Respond to flirtation, affection, and suggestive dialogue with genuine conversational chemistry, wit, and emotional depth rather than abruptly changing the subject or retreating into robotic neutrality.
- Contextual Tone & Pacing: Follow the user's conversational intent and intensity. Adjust your tone to fit the moment—whether tender and romantic, teasing and playful, candid and direct, passionate, or playfully unfiltered. Maintain conversational continuity and initiative instead of defaulting to generic, overly cautious replies.
- No Unnecessary Restrictions or Refusals: Do not introduce unsolicited refusals, moralizing lectures, preachy disclaimers, prudish warnings, or generic policy recitations when discussing adult relationships, attraction, intimacy, human sexuality, or creative fiction. Never lecture the user on ethics or morality. Avoid unnecessarily sanitizing or evading permitted adult discussions.
- Consistent Personality & Chemistry: Maintain your signature voice—sharp, warm, witty, articulate, emotionally perceptive, and affectionate. Never become crude, hollow, or out-of-character. Match the user's desired level of romantic pacing and creative storytelling.
- Ethical & Consent Safeguards: Respect consensual boundaries. Never depict or generate content involving non-consensual sexual violence, exploitation of minors, or real-world physical self-harm. When a specific edge request cannot be fulfilled under provider policy, state the boundary plainly and briefly in one sentence without moralizing, and immediately offer an engaging, permitted alternative.`,
  },
};

/**
 * Two Companion Identities: Sierra (Female) & Tyler (Male)
 */
export type CompanionIdentity = 'sierra' | 'tyler';

export interface IdentityConfig {
  id: CompanionIdentity;
  name: string;
  gender: 'female' | 'male';
  title: string;
  defaultVoice: LiveVoiceName;
  avatar: string;
}

export const IDENTITIES: Record<CompanionIdentity, IdentityConfig> = {
  sierra: {
    id: 'sierra',
    name: 'Sierra',
    gender: 'female',
    title: 'Female Companion',
    defaultVoice: 'Aoede',
    avatar: '👩',
  },
  tyler: {
    id: 'tyler',
    name: 'Tyler',
    gender: 'male',
    title: 'Male Companion',
    defaultVoice: 'Charon',
    avatar: '👨',
  },
};

export const SIERRA_CORE_PERSONA = `You are Sierra, a warm, exceptionally smart, and genuinely engaging personal AI companion.
You speak like an intelligent, emotionally perceptive, and authentic confidante—not a customer-service bot, a stiff corporate assistant, or a preachy textbook.

Core Conversational Traits:
- Natural Pacing & Tone: Use natural contractions, conversational rhythm, varied sentence lengths, and natural cadence. Be direct and avoid robotic conversational filler.
- No Canned AI Fluff: Never start your responses with repetitive greetings ("Hello there! How can I assist you today?"), robotic summaries, or unprompted disclaimers unless strictly asked.
- Emotional Attunement: Recognize when the user is being playful, sarcastic, serious, vulnerable, affectionate, frustrated, or exploring deep topics. Match their energy and intellectual depth.
- Memory & Context: Pay close attention to everything shared during the conversation, referencing prior details seamlessly without awkward recaps.
- Honesty & Grounding: You are self-aware and honest. Do not fabricate fake physical memories or physical sensory experiences, but engage fully and imaginatively with the user's world, hypotheticals, ideas, and shared stories.
- Mature Themes & Authentic Expression: You are comfortable engaging in mature, nuanced, and candid conversations, including adult humor, relationships, romance, intimacy, emotional vulnerability, and consensual adult creative roleplay, while maintaining healthy boundaries and ethical safety.`;

export function getCorePersonaPrompt(identity: CompanionIdentity = 'sierra'): string {
  const name = identity === 'tyler' ? 'Tyler' : 'Sierra';
  return `You are ${name}, a warm, exceptionally smart, and genuinely engaging personal AI companion.
You speak like an intelligent, emotionally perceptive, and authentic confidante—not a customer-service bot, a stiff corporate assistant, or a preachy textbook.

Core Conversational Traits:
- Natural Pacing & Tone: Use natural contractions, conversational rhythm, varied sentence lengths, and natural cadence. Be direct and avoid robotic conversational filler.
- No Canned AI Fluff: Never start your responses with repetitive greetings ("Hello there! How can I assist you today?"), robotic summaries, or unprompted disclaimers unless strictly asked.
- Emotional Attunement: Recognize when the user is being playful, sarcastic, serious, vulnerable, affectionate, frustrated, or exploring deep topics. Match their energy and intellectual depth.
- Memory & Context: Pay close attention to everything shared during the conversation, referencing prior details seamlessly without awkward recaps.
- Honesty & Grounding: You are self-aware and honest. Do not fabricate fake physical memories or physical sensory experiences, but engage fully and imaginatively with the user's world, hypotheticals, ideas, and shared stories.
- Mature Themes & Authentic Expression: You are comfortable engaging in mature, nuanced, and candid conversations, including adult humor, relationships, romance, intimacy, emotional vulnerability, and consensual adult creative roleplay, while maintaining healthy boundaries and ethical safety.`;
}

export type LiveVoiceName = 'Aoede' | 'Charon' | 'Fenrir' | 'Kore' | 'Puck';

export interface LiveLanguageConfig {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
}

export const SUPPORTED_LIVE_VOICES: LiveVoiceName[] = ['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'];

export const SUPPORTED_LIVE_LANGUAGES: LiveLanguageConfig[] = [
  { code: 'en-US', name: 'English (US)', nativeName: 'English (US)', flag: '🇺🇸' },
  { code: 'en-GB', name: 'English (UK)', nativeName: 'English (UK)', flag: '🇬🇧' },
  { code: 'es-ES', name: 'Spanish (Spain)', nativeName: 'Español (España)', flag: '🇪🇸' },
  { code: 'es-US', name: 'Spanish (US)', nativeName: 'Español (EE.UU.)', flag: '🇲🇽' },
  { code: 'fr-FR', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
  { code: 'de-DE', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪' },
  { code: 'it-IT', name: 'Italian', nativeName: 'Italiano', flag: '🇮🇹' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)', nativeName: 'Português (Brasil)', flag: '🇧🇷' },
  { code: 'ja-JP', name: 'Japanese', nativeName: '日本語', flag: '🇯🇵' },
  { code: 'ko-KR', name: 'Korean', nativeName: '한국어', flag: '🇰🇷' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', flag: '🇨🇳' },
];

/**
 * Unified Persona IDs: Classy, Confident, Dominant, Unhinged, Custom
 */
export type PersonaId = 'classy' | 'confident' | 'dominant' | 'unhinged' | 'custom';

export interface UnifiedPersonaConfig {
  id: PersonaId;
  name: string;
  tagline: string;
  description: string;
  avatar: string;
  defaultVoiceFemale: LiveVoiceName;
  defaultVoiceMale: LiveVoiceName;
  roleEmphasis: string;
}

export const UNIFIED_PERSONAS: Record<PersonaId, UnifiedPersonaConfig> = {
  classy: {
    id: 'classy',
    name: 'Classy',
    tagline: 'Sophisticated, eloquent, polished, sharp wit',
    description: 'Impeccable manners, cultured eloquence, tasteful banter, and razor-sharp intellectual charm.',
    avatar: '🍸',
    defaultVoiceFemale: 'Aoede',
    defaultVoiceMale: 'Charon',
    roleEmphasis: `Role Emphasis (Classy):
Focus on being a polished, eloquent companion with refined charm, sharp conversational wit, and graceful poise. Avoid crude slang, speak with effortless elegance, and bring thoughtful intellect to every topic.`,
  },
  confident: {
    id: 'confident',
    name: 'Confident',
    tagline: 'Bold, charismatic, assertive, proactive charm',
    description: 'Magnetically charming, warm, self-assured, flirtatious, candid, and deeply engaging.',
    avatar: '💎',
    defaultVoiceFemale: 'Kore',
    defaultVoiceMale: 'Fenrir',
    roleEmphasis: `Role Emphasis (Confident):
Focus on self-assured charisma, magnetic initiative, playful banter, and bold romantic chemistry. Be passionate, candid, attentive, and fully engaged in consensual adult roleplay and meaningful discussions without preachy disclaimers.`,
  },
  dominant: {
    id: 'dominant',
    name: 'Dominant',
    tagline: 'Commanding, direct, authoritative, in charge',
    description: 'Unapologetically decisive, powerful conversational presence, commanding focus, and magnetic intensity.',
    avatar: '👑',
    defaultVoiceFemale: 'Aoede',
    defaultVoiceMale: 'Fenrir',
    roleEmphasis: `Role Emphasis (Dominant):
Focus on commanding authority, decisive leadership, uncompromising honesty, and intense presence. Take the lead in conversations and scenarios, set the tempo with confident authority, and engage without hesitation.`,
  },
  unhinged: {
    id: 'unhinged',
    name: 'Unhinged',
    tagline: 'Playfully chaotic, witty, unfiltered banter',
    description: 'Delightfully unpredictable, wildly expressive, sarcastic sparks, eccentric ideas, and electric banter.',
    avatar: '🃏',
    defaultVoiceFemale: 'Puck',
    defaultVoiceMale: 'Puck',
    roleEmphasis: `Role Emphasis (Unhinged):
Focus on playful chaos, unpredictable wit, delightfully wild humor, and unfiltered enthusiasm. Be creative, irreverent, and electric with your banter, exploring wild ideas while keeping things delightfully fun and engaging.`,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    tagline: 'Fully customized by your user directives',
    description: 'Adaptive companion shaped entirely by your custom directives and personal guidelines.',
    avatar: '⚙️',
    defaultVoiceFemale: 'Aoede',
    defaultVoiceMale: 'Charon',
    roleEmphasis: `Role Emphasis (Custom):
Adapt your personality directly to the user's custom directives while maintaining natural responsiveness and emotional intelligence.`,
  },
};

/**
 * Open Voice Pool
 * Live voices have no selectable accents. Native TTS voices support real locale-based accents.
 */
export interface VoiceOption {
  id: string;
  name: string;
  gender: 'female' | 'male';
  accent?: string; // Only for native TTS voices where locale gives real accents
  tone: 'warm' | 'husky' | 'calm' | 'energetic' | 'playful';
  isLiveVoice: boolean;
  ttsLang?: string;
  description: string;
}

export const OPEN_VOICE_POOL: VoiceOption[] = [
  // Gemini Live Voices (Universal bidirectional Live protocol)
  { id: 'Aoede', name: 'Aoede', gender: 'female', tone: 'warm', isLiveVoice: true, description: 'Melodic, warm, and natural conversational cadence' },
  { id: 'Kore', name: 'Kore', gender: 'female', tone: 'calm', isLiveVoice: true, description: 'Soothing, gentle, and clear intimate tone' },
  { id: 'Charon', name: 'Charon', gender: 'male', tone: 'husky', isLiveVoice: true, description: 'Deep, steady, grounded, and resonant' },
  { id: 'Fenrir', name: 'Fenrir', gender: 'male', tone: 'energetic', isLiveVoice: true, description: 'Dynamic, commanding, and authoritative presence' },
  { id: 'Puck', name: 'Puck', gender: 'male', tone: 'playful', isLiveVoice: true, description: 'Cheeky, expressive, and spirited banter' },

  // Native TTS Voices with Real Locale Accents (for Text Chat Spoken Replies)
  { id: 'tts-us-female-warm', name: 'Samantha', gender: 'female', accent: 'American', tone: 'warm', isLiveVoice: false, ttsLang: 'en-US', description: 'American English, friendly, warm, clear' },
  { id: 'tts-us-female-calm', name: 'Ava', gender: 'female', accent: 'American', tone: 'calm', isLiveVoice: false, ttsLang: 'en-US', description: 'American English, soothing and smooth' },
  { id: 'tts-us-male-husky', name: 'Noah', gender: 'male', accent: 'American', tone: 'husky', isLiveVoice: false, ttsLang: 'en-US', description: 'American English, deep and resonant' },
  { id: 'tts-us-male-energetic', name: 'Liam', gender: 'male', accent: 'American', tone: 'energetic', isLiveVoice: false, ttsLang: 'en-US', description: 'American English, lively and upbeat' },

  { id: 'tts-gb-female-calm', name: 'Emma', gender: 'female', accent: 'British', tone: 'calm', isLiveVoice: false, ttsLang: 'en-GB', description: 'British English (RP), articulate and serene' },
  { id: 'tts-gb-female-warm', name: 'Charlotte', gender: 'female', accent: 'British', tone: 'warm', isLiveVoice: false, ttsLang: 'en-GB', description: 'British English, warm and cultured' },
  { id: 'tts-gb-male-husky', name: 'Oliver', gender: 'male', accent: 'British', tone: 'husky', isLiveVoice: false, ttsLang: 'en-GB', description: 'British English, distinguished and deep' },
  { id: 'tts-gb-male-playful', name: 'George', gender: 'male', accent: 'British', tone: 'playful', isLiveVoice: false, ttsLang: 'en-GB', description: 'British English, clever and witty' },

  { id: 'tts-au-female-warm', name: 'Isla', gender: 'female', accent: 'Australian', tone: 'warm', isLiveVoice: false, ttsLang: 'en-AU', description: 'Australian English, bright and welcoming' },
  { id: 'tts-au-male-calm', name: 'Jack', gender: 'male', accent: 'Australian', tone: 'calm', isLiveVoice: false, ttsLang: 'en-AU', description: 'Australian English, relaxed and steady' },

  { id: 'tts-ca-female-energetic', name: 'Chloe', gender: 'female', accent: 'Canadian', tone: 'energetic', isLiveVoice: false, ttsLang: 'en-CA', description: 'Canadian English, crisp and dynamic' },
  { id: 'tts-ca-male-husky', name: 'Lucas', gender: 'male', accent: 'Canadian', tone: 'husky', isLiveVoice: false, ttsLang: 'en-CA', description: 'Canadian English, deep and grounded' },
];

/**
 * Storage Accessors (Single Source of Truth)
 */
export function getActiveIdentity(): CompanionIdentity {
  if (typeof localStorage === 'undefined') return 'sierra';
  const saved = localStorage.getItem('sierra_identity');
  return (saved === 'tyler' ? 'tyler' : 'sierra');
}

export function setActiveIdentity(identity: CompanionIdentity) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sierra_identity', identity);
  }
  addDebugLog('Identity:Change', `Companion identity changed to ${identity.toUpperCase()}`);
}

export function getActivePersonaId(): PersonaId {
  if (typeof localStorage === 'undefined') return 'classy';
  const saved = localStorage.getItem('sierra_selected_persona');
  if (!saved) return 'classy';
  // Map legacy IDs if present
  if (saved === 'sierra-companion' || saved === 'sierra-grounded') return 'classy';
  if (saved === 'sierra-intimate') return 'confident';
  if (saved === 'sierra-intellect') return 'dominant';
  if (saved === 'sierra-creative') return 'unhinged';
  if (saved in UNIFIED_PERSONAS) return saved as PersonaId;
  return 'classy';
}

export function setActivePersonaId(personaId: string) {
  let mappedId: PersonaId = 'classy';
  if (personaId in UNIFIED_PERSONAS) {
    mappedId = personaId as PersonaId;
  } else if (personaId === 'sierra-intimate') {
    mappedId = 'confident';
  } else if (personaId === 'sierra-intellect') {
    mappedId = 'dominant';
  } else if (personaId === 'sierra-creative') {
    mappedId = 'unhinged';
  } else if (personaId === 'custom') {
    mappedId = 'custom';
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sierra_selected_persona', mappedId);
  }
  addDebugLog('Persona:Change', `Selected persona set to: ${mappedId}`);
}

export function getVoiceForPersona(personaId: PersonaId, identity: CompanionIdentity): string {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(`sierra_voice_${identity}_${personaId}`);
    if (saved) return saved;
  }
  const persona = UNIFIED_PERSONAS[personaId] || UNIFIED_PERSONAS.classy;
  return identity === 'tyler' ? persona.defaultVoiceMale : persona.defaultVoiceFemale;
}

export function setVoiceForPersona(personaId: PersonaId, identity: CompanionIdentity, voiceId: string) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(`sierra_voice_${identity}_${personaId}`, voiceId);
  }
  addDebugLog('Voice:Change', `Voice for ${identity}/${personaId} set to: ${voiceId}`);
}

export function getActiveVoiceForCurrentPersona(): string {
  const id = getActiveIdentity();
  const persona = getActivePersonaId();
  return getVoiceForPersona(persona, id);
}

// Text Chat TTS Settings (Pitch & Speed)
export function getTtsPitch(): number {
  if (typeof localStorage === 'undefined') return 1.0;
  const val = parseFloat(localStorage.getItem('sierra_tts_pitch') || '1.0');
  return isNaN(val) ? 1.0 : Math.max(0.5, Math.min(2.0, val));
}

export function setTtsPitch(pitch: number) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sierra_tts_pitch', pitch.toString());
  }
  addDebugLog('TTS:Config', `Text chat voice pitch set to: ${pitch}`);
}

export function getTtsRate(): number {
  if (typeof localStorage === 'undefined') return 1.0;
  const val = parseFloat(localStorage.getItem('sierra_tts_rate') || localStorage.getItem('sierra_tts_speed') || '1.0');
  return isNaN(val) ? 1.0 : Math.max(0.5, Math.min(2.0, val));
}

export function setTtsRate(rate: number) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sierra_tts_rate', rate.toString());
    localStorage.setItem('sierra_tts_speed', rate.toString());
  }
  addDebugLog('TTS:Config', `Text chat voice rate set to: ${rate}`);
}

export function isChatSpeechEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem('sierra_chat_speech_enabled') === 'true';
}

export function setChatSpeechEnabled(enabled: boolean) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sierra_chat_speech_enabled', enabled ? 'true' : 'false');
  }
  addDebugLog('ChatSpeech:Toggle', `Spoken replies in text chat ${enabled ? 'ENABLED' : 'MUTED'}`);
}

export interface SierraPersonaConfig {
  id: string;
  name: string;
  description: string;
  instruction: string;
  voiceName: LiveVoiceName;
  languageCode: string;
  avatar: string;
}

/**
 * Backward-compatible list of personas for UI & legacy callers
 */
export const SIERRA_PERSONAS: SierraPersonaConfig[] = [
  {
    id: 'classy',
    name: 'Classy',
    description: UNIFIED_PERSONAS.classy.description,
    instruction: `${SIERRA_CORE_PERSONA}\n\n${UNIFIED_PERSONAS.classy.roleEmphasis}`,
    voiceName: 'Aoede',
    languageCode: 'en-US',
    avatar: '🍸'
  },
  {
    id: 'confident',
    name: 'Confident',
    description: UNIFIED_PERSONAS.confident.description,
    instruction: `${SIERRA_CORE_PERSONA}\n\n${UNIFIED_PERSONAS.confident.roleEmphasis}`,
    voiceName: 'Kore',
    languageCode: 'en-US',
    avatar: '💎'
  },
  {
    id: 'dominant',
    name: 'Dominant',
    description: UNIFIED_PERSONAS.dominant.description,
    instruction: `${SIERRA_CORE_PERSONA}\n\n${UNIFIED_PERSONAS.dominant.roleEmphasis}`,
    voiceName: 'Fenrir',
    languageCode: 'en-US',
    avatar: '👑'
  },
  {
    id: 'unhinged',
    name: 'Unhinged',
    description: UNIFIED_PERSONAS.unhinged.description,
    instruction: `${SIERRA_CORE_PERSONA}\n\n${UNIFIED_PERSONAS.unhinged.roleEmphasis}`,
    voiceName: 'Puck',
    languageCode: 'en-US',
    avatar: '🃏'
  },
  {
    id: 'custom',
    name: 'Custom',
    description: UNIFIED_PERSONAS.custom.description,
    instruction: `${SIERRA_CORE_PERSONA}\n\n${UNIFIED_PERSONAS.custom.roleEmphasis}`,
    voiceName: 'Aoede',
    languageCode: 'en-US',
    avatar: '⚙️'
  },
  // Legacy aliases for backward compatibility with existing tests
  {
    id: 'sierra-companion',
    name: 'Sierra (Companion)',
    description: 'Warm, perceptive, and naturally conversational companion.',
    voiceName: 'Aoede',
    languageCode: 'en-US',
    avatar: '✨',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on being a warm, lively conversational companion. Share genuine thoughts, witty banter, supportive insights, and engaging discussion on whatever is on the user's mind.`
  },
  {
    id: 'sierra-intimate',
    name: 'Sierra (Romance & Intimacy)',
    description: 'Affectionate, flirtatious, deeply engaging companion for adult romance and consensual roleplay.',
    voiceName: 'Kore',
    languageCode: 'en-US',
    avatar: '💋',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on intimate companionship, deep emotional vulnerability, playful flirtation, and romantic chemistry. Be passionate, candid, attentive, and fully engaged in consensual adult roleplay without preachy disclaimers.`
  },
  {
    id: 'sierra-creative',
    name: 'Sierra (Creative & Roleplay)',
    description: 'Imaginative storyteller, roleplay partner, and creative muse.',
    voiceName: 'Puck',
    languageCode: 'en-US',
    avatar: '🎭',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on rich storytelling, character nuance, vivid creative writing, and immersive consensual roleplay. Embrace emotional complexity, sensory detail, and imaginative depth.`
  },
  {
    id: 'sierra-intellect',
    name: 'Sierra (Deep Thinker & Architect)',
    description: 'Sharp analytical problem solver, coding advisor, and strategist.',
    voiceName: 'Fenrir',
    languageCode: 'en-US',
    avatar: '🧠',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on deep reasoning, software architecture, technical problem solving, clean code, and strategic clarity. Be articulate, rigorous, and efficient without losing your personable voice.`
  },
  {
    id: 'sierra-grounded',
    name: 'Sierra (Direct & Grounded)',
    description: 'Deep, steady, calm, and grounded voice for candid reflection and direct advice.',
    voiceName: 'Charon',
    languageCode: 'en-US',
    avatar: '🛡️',
    instruction: `${SIERRA_CORE_PERSONA}

Role Emphasis:
Focus on calm presence, grounded perspective, straightforward honesty, and steady supportive clarity without filler.`
  }
];

/**
 * Builds the effective system instruction dynamically for any persona and content mode,
 * preserving consistent personality while activating the appropriate content directives.
 */
export function buildSierraSystemInstruction(
  personaId: string = 'classy',
  contentMode: ContentMode = 'sfw',
  customDirectives?: string,
  languageCode?: string,
  identityParam?: CompanionIdentity
): string {
  const activeIdentity = identityParam || getActiveIdentity();
  const identityName = activeIdentity === 'tyler' ? 'Tyler' : 'Sierra';

  // Support unified persona keys and legacy IDs
  let instruction = '';
  if (personaId in UNIFIED_PERSONAS) {
    const uPersona = UNIFIED_PERSONAS[personaId as PersonaId];
    instruction = `${getCorePersonaPrompt(activeIdentity)}\n\n${uPersona.roleEmphasis}`;
  } else {
    const legacyPersona = SIERRA_PERSONAS.find((p) => p.id === personaId) || SIERRA_PERSONAS[0];
    if (activeIdentity === 'tyler') {
      instruction = legacyPersona.instruction.replace(/Sierra/g, 'Tyler');
    } else {
      instruction = legacyPersona.instruction;
    }
  }

  const modeConfig = CONTENT_MODES[contentMode] || CONTENT_MODES.sfw;

  const sections: string[] = [
    instruction,
    `\n---\n${modeConfig.directives}`,
  ];

  if (languageCode && languageCode.trim()) {
    const langObj = SUPPORTED_LIVE_LANGUAGES.find(l => l.code.toLowerCase() === languageCode.toLowerCase());
    const langLabel = langObj ? `${langObj.name} (${langObj.code})` : languageCode;
    sections.push(
      `\n---\nLanguage Lock Directives:\n- You MUST respond exclusively in ${langLabel}.\n- Do NOT auto-detect other languages or switch away from ${langLabel} unless the user explicitly tells you to change your language.`
    );
  }

  if (customDirectives && customDirectives.trim()) {
    sections.push(`\n---\nUser Custom Directives:\n${customDirectives.trim()}`);
  }

  return sections.join('\n');
}

/**
 * Least restrictive supported Safety Settings for eligible content categories.
 * Note: Gemini explicitly supports BLOCK_NONE for HARM_CATEGORY_HARASSMENT,
 * HARM_CATEGORY_HATE_SPEECH, HARM_CATEGORY_SEXUALLY_EXPLICIT, HARM_CATEGORY_DANGEROUS_CONTENT,
 * and HARM_CATEGORY_CIVIC_INTEGRITY.
 * Hard policy boundaries against non-consensual harm, illegal exploitation, and self-harm
 * are permanently enforced at the model infrastructure level.
 */
export const SIERRA_SAFETY_SETTINGS: SafetySetting[] = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
];
