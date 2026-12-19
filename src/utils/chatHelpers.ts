import type { ChatMessage, ChatSession, ProviderProfile } from '../types';

export function createId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Generates a concise chat title from the user's first message.
 */
export function generateChatTitle(content: string): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'گفت‌وگوی جدید';
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 42).trim()}…`;
}

/**
 * Rough token count estimate suitable for mixed Persian/English text.
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Persian/Arabic characters average ~1.5-2 chars per token; ASCII ~4 chars/token.
  const rtlChars = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
  const otherChars = trimmed.length - rtlChars;
  return Math.max(1, Math.round(rtlChars / 2 + otherChars / 4));
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '۰ ثانیه';
  if (ms < 1000) return `${Math.round(ms).toLocaleString('fa-IR')} میلی‌ثانیه`;
  return `${(ms / 1000).toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ثانیه`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPersianTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function formatRelativeGroup(iso: string, now = Date.now()): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'قدیمی‌تر';
  const diffDays = Math.floor((now - ts) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'امروز';
  if (diffDays === 1) return 'دیروز';
  if (diffDays <= 7) return '۷ روز اخیر';
  return 'قدیمی‌تر';
}

/**
 * Limits outgoing conversation history to the configured number of recent messages.
 */
export function selectContextMessages(messages: ChatMessage[], contextLimit: number): ChatMessage[] {
  const valid = messages.filter((m) => !m.error && (m.content.trim() || (m.attachments && m.attachments.length > 0)));
  if (contextLimit <= 0 || valid.length <= contextLimit) return valid;
  return valid.slice(valid.length - contextLimit);
}

/**
 * Exports a chat session to readable Markdown format.
 */
export function exportSessionToMarkdown(session: ChatSession): string {
  const lines: string[] = [`# ${session.title}`, ''];
  if (session.systemPrompt?.trim()) {
    lines.push(`> **دستورالعمل سیستم:** ${session.systemPrompt.trim()}`, '');
  }
  for (const msg of session.messages) {
    const speaker = msg.role === 'user' ? 'کاربر' : `دستیار${msg.model ? ` (${msg.model})` : ''}`;
    lines.push(`## ${speaker}`, '');
    if (msg.reasoning?.trim()) {
      lines.push('<details><summary>روند استدلال</summary>', '', msg.reasoning.trim(), '', '</details>', '');
    }
    lines.push(msg.content || (msg.error ? `خطا: ${msg.error}` : ''), '');
    if (msg.attachments && msg.attachments.length > 0) {
      lines.push(`_پیوست‌ها: ${msg.attachments.map((a) => a.name).join('، ')}_`, '');
    }
    lines.push('---', '');
  }
  return lines.join('\n');
}

/**
 * Strips API keys when exporting profiles to backup JSON so secrets aren't leaked accidentally.
 */
export function sanitizeProfilesForBackup(profiles: ProviderProfile[]): ProviderProfile[] {
  return profiles.map((p) => ({
    ...p,
    apiKey: '',
  }));
}

export function validateImportedSessions(raw: unknown): ChatSession[] {
  if (!Array.isArray(raw)) {
    throw new Error('ساختار فایل پشتیبان نامعتبر است.');
  }
  const sessions: ChatSession[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.title !== 'string' || !Array.isArray(obj.messages)) {
      continue;
    }
    const messages: ChatMessage[] = obj.messages
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({
        id: typeof m.id === 'string' ? m.id : createId('msg'),
        role: m.role as 'user' | 'assistant',
        content: m.content as string,
        reasoning: typeof m.reasoning === 'string' ? m.reasoning : undefined,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
        model: typeof m.model === 'string' ? m.model : undefined,
        profileName: typeof m.profileName === 'string' ? m.profileName : undefined,
      }));
    sessions.push({
      id: obj.id,
      title: obj.title,
      messages,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      pinned: Boolean(obj.pinned),
      personaId: typeof obj.personaId === 'string' ? obj.personaId : undefined,
      systemPrompt: typeof obj.systemPrompt === 'string' ? obj.systemPrompt : undefined,
    });
  }
  return sessions;
}

export function sortSessions(sessions: ChatSession[]): ChatSession[] {
  return [...sessions].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
