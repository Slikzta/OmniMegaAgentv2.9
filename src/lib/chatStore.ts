import { ChatMessage } from '../types';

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
        title: 'Neural Chat',
        timestamp: Date.now(),
      };
      return [defaultSession];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [{ id: 'global-session', title: 'Neural Chat', timestamp: Date.now() }];
  } catch {
    return [{ id: 'global-session', title: 'Neural Chat', timestamp: Date.now() }];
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
    
    // Ensure this session exists in sessions list metadata
    const sessions = getStoredChatSessions();
    const existingIdx = sessions.findIndex((s) => s.id === sessionId);
    if (existingIdx >= 0) {
      sessions[existingIdx].timestamp = Date.now();
      saveStoredChatSessions(sessions);
    } else {
      const title = messages[0]?.content
        ? messages[0].content.slice(0, 30) + (messages[0].content.length > 30 ? '...' : '')
        : 'Neural Chat';
      sessions.unshift({
        id: sessionId,
        title,
        timestamp: Date.now(),
      });
      saveStoredChatSessions(sessions);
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
      title: 'Neural Chat',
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
