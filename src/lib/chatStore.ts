import { ChatMessage } from '../types';
import {
  getConversationSummaries,
  summarizeAndSaveConversation,
  STORAGE_KEY_CONVERSATION_SUMMARIES,
  MAX_CONVERSATION_SUMMARIES,
  ConversationSummary,
} from './persona';

export interface ChatSessionMeta {
  id: string;
  title: string;
  timestamp: number;
}

const STORAGE_KEY_SESSIONS = 'sierra_chat_sessions';
const STORAGE_KEY_ACTIVE_SESSION = 'sierra_active_session_id';
const STORAGE_KEY_PREFIX_MSGS = 'sierra_msgs_';

type StoreListener = () => void;
const listeners = new Set<StoreListener>();

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener();
    } catch (e) {
      console.warn('chatStore listener error:', e);
    }
  }
}

/**
 * Derives a clean ~40-character chat session title from the first user message.
 */
export function deriveChatTitleFromMessage(text: string, maxLen: number = 40): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Chat';
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).trim() + '...';
}

/**
 * Loads all stored chat sessions metadata from localStorage.
 */
export function getStoredChatSessions(): ChatSessionMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) {
      // Default initial session
      const defaultSession: ChatSessionMeta = {
        id: 'global-session',
        title: 'New Chat',
        timestamp: Date.now(),
      };
      return [defaultSession];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [{ id: 'global-session', title: 'New Chat', timestamp: Date.now() }];
  } catch {
    return [{ id: 'global-session', title: 'New Chat', timestamp: Date.now() }];
  }
}

/**
 * Saves sessions list metadata.
 */
export function saveStoredChatSessions(sessions: ChatSessionMeta[]) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(sessions));
    notifyListeners();
  } catch (err) {
    console.warn('Failed to save chat sessions metadata:', err);
  }
}

/**
 * Gets currently active session ID.
 */
export function getActiveSessionId(): string {
  if (typeof localStorage === 'undefined') return 'global-session';
  const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_SESSION);
  return saved || 'global-session';
}

/**
 * Sets active session ID.
 */
export function setActiveSessionId(sessionId: string) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY_ACTIVE_SESSION, sessionId);
  notifyListeners();
}

/**
 * Loads messages for a given session from local storage.
 */
export function getStoredMessages(sessionId: string): ChatMessage[] {
  if (typeof localStorage === 'undefined' || !sessionId) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX_MSGS}${sessionId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Persists messages for a given session to local storage.
 */
export function saveStoredMessages(sessionId: string, messages: ChatMessage[]) {
  if (typeof localStorage === 'undefined' || !sessionId) return;
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX_MSGS}${sessionId}`, JSON.stringify(messages));
    
    const firstUserMsg = messages.find((m) => m.role === 'user' && m.content?.trim());
    const autoDerivedTitle = firstUserMsg ? deriveChatTitleFromMessage(firstUserMsg.content, 40) : null;

    // Ensure this session exists in sessions list metadata
    const sessions = getStoredChatSessions();
    const existingIdx = sessions.findIndex((s) => s.id === sessionId);
    let sessionTitle = 'New Chat';
    if (existingIdx >= 0) {
      sessions[existingIdx].timestamp = Date.now();
      const currentTitle = sessions[existingIdx].title || 'New Chat';
      if ((currentTitle === 'New Chat' || currentTitle === 'Neural Chat') && autoDerivedTitle) {
        sessions[existingIdx].title = autoDerivedTitle;
      }
      sessionTitle = sessions[existingIdx].title;
      saveStoredChatSessions(sessions);
    } else {
      sessionTitle = autoDerivedTitle || 'New Chat';
      sessions.unshift({
        id: sessionId,
        title: sessionTitle,
        timestamp: Date.now(),
      });
      saveStoredChatSessions(sessions);
    }

    if (messages.length > 0) {
      summarizeAndSaveConversation(
        sessionId,
        messages.map((m) => ({ role: m.role, content: m.content })),
        sessionTitle,
        'chat'
      );
    }

    notifyListeners();
  } catch (err) {
    console.warn('Failed to persist messages to localStorage:', err);
  }
}

/**
 * Creates a new local chat session.
 */
export function createStoredSession(title: string = 'New Chat'): ChatSessionMeta {
  const newSession: ChatSessionMeta = {
    id: `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    title,
    timestamp: Date.now(),
  };
  const sessions = getStoredChatSessions();
  sessions.unshift(newSession);
  saveStoredChatSessions(sessions);
  setActiveSessionId(newSession.id);
  saveStoredMessages(newSession.id, []);
  return newSession;
}

/**
 * Renames a local chat session.
 */
export function renameStoredSession(sessionId: string, newTitle: string) {
  const sessions = getStoredChatSessions();
  const target = sessions.find((s) => s.id === sessionId);
  if (target) {
    target.title = newTitle.trim() || 'Untitled Chat';
    target.timestamp = Date.now();
    saveStoredChatSessions(sessions);
  }
}

/**
 * Deletes a local chat session and its persisted messages.
 */
export function deleteStoredSession(sessionId: string): string {
  let sessions = getStoredChatSessions().filter((s) => s.id !== sessionId);
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(`${STORAGE_KEY_PREFIX_MSGS}${sessionId}`);
  }
  if (sessions.length === 0) {
    const fallback: ChatSessionMeta = {
      id: 'global-session',
      title: 'New Chat',
      timestamp: Date.now(),
    };
    sessions = [fallback];
    saveStoredMessages(fallback.id, []);
  }
  saveStoredChatSessions(sessions);

  const activeId = getActiveSessionId();
  if (activeId === sessionId) {
    const nextActive = sessions[0].id;
    setActiveSessionId(nextActive);
    return nextActive;
  }
  return activeId;
}

/**
 * Clears messages for a session.
 */
export function clearStoredMessages(sessionId: string) {
  if (typeof localStorage === 'undefined' || !sessionId) return;
  localStorage.removeItem(`${STORAGE_KEY_PREFIX_MSGS}${sessionId}`);
  notifyListeners();
}

/**
 * React hook subscription for chat store.
 */
export function subscribeChatStore(listener: StoreListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface LocalBackupPayload {
  version: number;
  exportedAt: string;
  summaries: ConversationSummary[];
  sessions: ChatSessionMeta[];
  messagesBySession: Record<string, ChatMessage[]>;
  preferences?: {
    companionIdentity?: string | null;
    selectedPersona?: string | null;
    contentMode?: string | null;
    customDirectives?: string | null;
  };
}

/**
 * Exports all local on-device conversation summaries, chat history, and non-secret preferences as a JSON string.
 */
export function exportLocalBackupData(): string {
  const summaries = getConversationSummaries();
  const sessions = getStoredChatSessions();
  const messagesBySession: Record<string, ChatMessage[]> = {};
  for (const s of sessions) {
    messagesBySession[s.id] = getStoredMessages(s.id);
  }

  const payload: LocalBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    summaries,
    sessions,
    messagesBySession,
    preferences: typeof localStorage !== 'undefined' ? {
      companionIdentity: localStorage.getItem('sierra_companion_identity'),
      selectedPersona: localStorage.getItem('sierra_selected_persona'),
      contentMode: localStorage.getItem('sierra_content_mode'),
      customDirectives: localStorage.getItem('sierra_custom_directives'),
    } : undefined,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Imports and restores local on-device conversation summaries, chat history, and preferences from a JSON backup string.
 */
export function importLocalBackupData(jsonText: string): { summariesCount: number; sessionsCount: number } {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup JSON format');
  }

  let summariesCount = 0;
  let sessionsCount = 0;

  if (typeof localStorage !== 'undefined') {
    if (Array.isArray(parsed.summaries)) {
      const validSummaries: ConversationSummary[] = parsed.summaries
        .filter((item: any) => item && typeof item.id === 'string' && typeof item.summary === 'string' && item.summary.trim().length > 0)
        .map((item: any) => ({
          id: String(item.id),
          source: item.source === 'live' ? 'live' : 'chat',
          title: item.title ? String(item.title) : undefined,
          summary: String(item.summary).slice(0, 300),
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        }))
        .slice(-MAX_CONVERSATION_SUMMARIES);

      localStorage.setItem(STORAGE_KEY_CONVERSATION_SUMMARIES, JSON.stringify(validSummaries));
      summariesCount = validSummaries.length;
    }

    if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
      const validSessions: ChatSessionMeta[] = parsed.sessions
        .filter((s: any) => s && typeof s.id === 'string')
        .map((s: any) => ({
          id: String(s.id),
          title: s.title ? String(s.title) : 'Neural Chat',
          timestamp: typeof s.timestamp === 'number' ? s.timestamp : Date.now(),
        }));

      if (validSessions.length > 0) {
        saveStoredChatSessions(validSessions);
        sessionsCount = validSessions.length;
      }
    }

    if (parsed.messagesBySession && typeof parsed.messagesBySession === 'object') {
      for (const [sid, msgs] of Object.entries(parsed.messagesBySession)) {
        if (Array.isArray(msgs)) {
          localStorage.setItem(`${STORAGE_KEY_PREFIX_MSGS}${sid}`, JSON.stringify(msgs));
        }
      }
    }

    if (parsed.preferences && typeof parsed.preferences === 'object') {
      const prefs = parsed.preferences;
      if (typeof prefs.companionIdentity === 'string') {
        localStorage.setItem('sierra_companion_identity', prefs.companionIdentity);
      }
      if (typeof prefs.selectedPersona === 'string') {
        localStorage.setItem('sierra_selected_persona', prefs.selectedPersona);
      }
      if (typeof prefs.contentMode === 'string') {
        localStorage.setItem('sierra_content_mode', prefs.contentMode);
      }
      if (typeof prefs.customDirectives === 'string') {
        localStorage.setItem('sierra_custom_directives', prefs.customDirectives);
      }
    }
  }

  notifyListeners();
  return { summariesCount, sessionsCount };
}
