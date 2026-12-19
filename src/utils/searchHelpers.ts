import type { ChatMessage, ChatSession } from '../types';

export type SearchScope = 'all' | 'titles' | 'messages';

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export interface MessageSearchMatch {
  sessionId: string;
  sessionTitle: string;
  messageId: string;
  role: ChatMessage['role'];
  snippet: string;
  createdAt: string;
}

export interface SessionSearchResult {
  session: ChatSession;
  titleMatched: boolean;
  messageMatches: MessageSearchMatch[];
}

/**
 * Normalizes Persian/Arabic letter variants (ي/ی, ك/ک) and whitespace
 * so search behaves reliably across keyboards.
 */
export function normalizePersianSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ۀ/g, 'ه')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/\s+/g, ' ');
}

/**
 * Builds a concise context snippet centered around the first match in a message.
 */
export function buildMatchSnippet(rawText: string, rawQuery: string, radius = 42): string {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  const normalizedText = normalizePersianSearch(cleaned);
  const normalizedQuery = normalizePersianSearch(rawQuery.trim());
  if (!normalizedQuery) return cleaned.slice(0, radius * 2);

  const matchIdx = normalizedText.indexOf(normalizedQuery);
  if (matchIdx === -1) return cleaned.slice(0, radius * 2);

  const start = Math.max(0, matchIdx - radius);
  const end = Math.min(cleaned.length, matchIdx + normalizedQuery.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < cleaned.length ? '…' : '';
  return `${prefix}${cleaned.slice(start, end).trim()}${suffix}`;
}

/**
 * Splits text into plain and matched segments for safe React <mark> rendering
 * (zero dangerouslySetInnerHTML).
 */
export function splitHighlightSegments(text: string, rawQuery: string): HighlightSegment[] {
  const query = rawQuery.trim();
  if (!query) return [{ text, match: false }];

  const normQuery = normalizePersianSearch(query);
  if (!normQuery) return [{ text, match: false }];

  // Build normalized character map back to original string indices
  const origIndices: number[] = [];
  let normChars = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const normCh = normalizePersianSearch(ch);
    if (!normCh) continue;
    for (let k = 0; k < normCh.length; k += 1) {
      normChars += normCh[k];
      origIndices.push(i);
    }
  }

  const segments: HighlightSegment[] = [];
  let origCursor = 0;
  let searchCursor = 0;

  while (searchCursor < normChars.length) {
    const found = normChars.indexOf(normQuery, searchCursor);
    if (found === -1) break;

    const origStart = origIndices[found];
    const origEnd = origIndices[found + normQuery.length - 1] + 1;

    if (origStart > origCursor) {
      segments.push({ text: text.slice(origCursor, origStart), match: false });
    }
    segments.push({ text: text.slice(origStart, origEnd), match: true });

    origCursor = origEnd;
    searchCursor = found + normQuery.length;
  }

  if (origCursor < text.length) {
    segments.push({ text: text.slice(origCursor), match: false });
  }

  return segments.length > 0 ? segments : [{ text, match: false }];
}

/**
 * Searches across conversation titles and message contents, respecting the selected scope.
 */
export function searchSessionsAndMessages(
  sessions: ChatSession[],
  rawQuery: string,
  scope: SearchScope = 'all',
  maxMatchesPerSession = 3
): { results: SessionSearchResult[]; totalMatches: number } {
  const query = rawQuery.trim();
  const normQuery = normalizePersianSearch(query);
  if (!normQuery) {
    return {
      results: sessions.map((session) => ({ session, titleMatched: false, messageMatches: [] })),
      totalMatches: 0,
    };
  }

  const results: SessionSearchResult[] = [];
  let totalMatches = 0;

  for (const session of sessions) {
    const titleMatched =
      scope !== 'messages' && normalizePersianSearch(session.title).includes(normQuery);

    const messageMatches: MessageSearchMatch[] = [];
    if (scope !== 'titles') {
      for (const msg of session.messages) {
        if (!msg.content) continue;
        if (normalizePersianSearch(msg.content).includes(normQuery)) {
          totalMatches += 1;
          if (messageMatches.length < maxMatchesPerSession) {
            messageMatches.push({
              sessionId: session.id,
              sessionTitle: session.title,
              messageId: msg.id,
              role: msg.role,
              snippet: buildMatchSnippet(msg.content, query),
              createdAt: msg.createdAt,
            });
          }
        }
      }
    }

    if (titleMatched) totalMatches += 1;

    if (titleMatched || messageMatches.length > 0) {
      results.push({ session, titleMatched, messageMatches });
    }
  }

  return { results, totalMatches };
}
