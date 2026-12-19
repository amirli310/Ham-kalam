import type { ChatSession, ChatSettings, ProviderProfile } from '../types';
import { PERSONA_PRESETS, PROVIDER_PRESETS } from '../data/presets';
import { createId } from './chatHelpers';

const STORAGE_KEYS = {
  profiles: 'hamkalam_profiles_v1',
  activeProfileId: 'hamkalam_active_profile_v1',
  sessions: 'hamkalam_sessions_v1',
  activeSessionId: 'hamkalam_active_session_v1',
  settings: 'hamkalam_settings_v1',
} as const;

export function createDefaultProfile(): ProviderProfile {
  const defaultPreset = PROVIDER_PRESETS[0]; // OpenAI
  return {
    id: createId('prof'),
    name: 'اتصال اصلی (OpenAI / سفارشی)',
    apiFormat: defaultPreset.apiFormat,
    baseUrl: defaultPreset.baseUrl,
    apiKey: '',
    defaultModel: 'gpt-4o-mini',
    availableModels: [...defaultPreset.suggestedModels],
    customHeaders: [],
    rememberKey: true,
  };
}

export function createDefaultSettings(): ChatSettings {
  const general = PERSONA_PRESETS[0];
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return {
    temperature: 0.7,
    topP: 1,
    maxTokens: 2048,
    contextLimit: 20,
    stream: true,
    personaId: general.id,
    systemPrompt: general.systemPrompt,
    theme: prefersDark ? 'dark' : 'light',
  };
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadProfiles(): ProviderProfile[] {
  const list = safeReadJson<ProviderProfile[]>(STORAGE_KEYS.profiles, []);
  if (!Array.isArray(list) || list.length === 0) {
    return [createDefaultProfile()];
  }
  return list.map((p) => ({
    ...p,
    apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
    availableModels: Array.isArray(p.availableModels) ? p.availableModels : [],
    customHeaders: Array.isArray(p.customHeaders) ? p.customHeaders : [],
    rememberKey: p.rememberKey !== false,
  }));
}

export function saveProfiles(profiles: ProviderProfile[]): void {
  try {
    const toPersist = profiles.map((p) => ({
      ...p,
      // Respect user choice: never write API key to disk if rememberKey is off
      apiKey: p.rememberKey ? p.apiKey : '',
    }));
    localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(toPersist));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadActiveProfileId(profiles: ProviderProfile[]): string {
  const saved = localStorage.getItem(STORAGE_KEYS.activeProfileId);
  if (saved && profiles.some((p) => p.id === saved)) return saved;
  return profiles[0]?.id || '';
}

export function saveActiveProfileId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.activeProfileId, id);
  } catch {
    // ignore
  }
}

export function loadSessions(): ChatSession[] {
  const list = safeReadJson<ChatSession[]>(STORAGE_KEYS.sessions, []);
  return Array.isArray(list) ? list : [];
}

export function saveSessions(sessions: ChatSession[]): void {
  try {
    // Trim transient streaming flags before saving
    const cleaned = sessions.map((s) => ({
      ...s,
      messages: s.messages.map((m) => {
        if (!m.isStreaming) return m;
        const { isStreaming: _ignore, ...rest } = m;
        return rest;
      }),
    }));
    localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadActiveSessionId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.activeSessionId);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(STORAGE_KEYS.activeSessionId, id);
    } else {
      localStorage.removeItem(STORAGE_KEYS.activeSessionId);
    }
  } catch {
    // ignore
  }
}

export function loadSettings(): ChatSettings {
  const defaults = createDefaultSettings();
  const saved = safeReadJson<Partial<ChatSettings>>(STORAGE_KEYS.settings, {});
  return {
    ...defaults,
    ...saved,
    theme: saved.theme === 'dark' || saved.theme === 'light' ? saved.theme : defaults.theme,
  };
}

export function saveSettings(settings: ChatSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
