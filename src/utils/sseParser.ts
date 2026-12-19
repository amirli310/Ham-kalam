import type { ApiFormat, StreamEvent } from '../types';

/**
 * Parses an OpenAI-compatible, Anthropic, or Gemini SSE JSON payload into
 * normalized StreamEvents.
 */
export function parseUpstreamSseData(apiFormat: ApiFormat, dataStr: string, eventType?: string): StreamEvent[] {
  const trimmed = dataStr.trim();
  if (!trimmed) return [];
  if (trimmed === '[DONE]') return [{ type: 'done' }];

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return [];
  }

  const events: StreamEvent[] = [];

  if (apiFormat === 'openai') {
    if (payload.error && typeof payload.error === 'object') {
      const errObj = payload.error as Record<string, unknown>;
      events.push({ type: 'error', message: String(errObj.message || 'خطای سرویس هوش مصنوعی') });
      return events;
    }

    const choices = Array.isArray(payload.choices) ? payload.choices : [];
    if (choices.length > 0 && choices[0] && typeof choices[0] === 'object') {
      const choice = choices[0] as Record<string, unknown>;
      const delta = (choice.delta && typeof choice.delta === 'object'
        ? choice.delta
        : choice.message && typeof choice.message === 'object'
          ? choice.message
          : {}) as Record<string, unknown>;

      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
        events.push({ type: 'reasoning', text: delta.reasoning_content });
      } else if (typeof delta.reasoning === 'string' && delta.reasoning) {
        events.push({ type: 'reasoning', text: delta.reasoning });
      }

      if (typeof delta.content === 'string' && delta.content) {
        events.push({ type: 'delta', text: delta.content });
      } else if (Array.isArray(delta.content)) {
        for (const part of delta.content) {
          if (part && typeof part === 'object' && (part as Record<string, unknown>).type === 'text') {
            const txt = String((part as Record<string, unknown>).text || '');
            if (txt) events.push({ type: 'delta', text: txt });
          }
        }
      }
    }

    if (payload.usage && typeof payload.usage === 'object') {
      const u = payload.usage as Record<string, unknown>;
      events.push({
        type: 'usage',
        promptTokens: typeof u.prompt_tokens === 'number' ? u.prompt_tokens : undefined,
        completionTokens: typeof u.completion_tokens === 'number' ? u.completion_tokens : undefined,
        totalTokens: typeof u.total_tokens === 'number' ? u.total_tokens : undefined,
      });
    }
    return events;
  }

  if (apiFormat === 'anthropic') {
    const type = String(payload.type || eventType || '');
    if (type === 'error') {
      const errObj = (payload.error || {}) as Record<string, unknown>;
      events.push({ type: 'error', message: String(errObj.message || 'خطای سرویس Anthropic') });
      return events;
    }
    if (type === 'content_block_delta' && payload.delta && typeof payload.delta === 'object') {
      const delta = payload.delta as Record<string, unknown>;
      if (delta.type === 'text_delta' && typeof delta.text === 'string') {
        events.push({ type: 'delta', text: delta.text });
      } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
        events.push({ type: 'reasoning', text: delta.thinking });
      }
    }
    if (type === 'message_start' && payload.message && typeof payload.message === 'object') {
      const msg = payload.message as Record<string, unknown>;
      if (msg.usage && typeof msg.usage === 'object') {
        const u = msg.usage as Record<string, unknown>;
        if (typeof u.input_tokens === 'number') {
          events.push({ type: 'usage', promptTokens: u.input_tokens });
        }
      }
    }
    if (type === 'message_delta' && payload.usage && typeof payload.usage === 'object') {
      const u = payload.usage as Record<string, unknown>;
      if (typeof u.output_tokens === 'number') {
        events.push({ type: 'usage', completionTokens: u.output_tokens });
      }
    }
    if (type === 'message_stop') {
      events.push({ type: 'done' });
    }
    return events;
  }

  // Gemini native SSE
  if (payload.error && typeof payload.error === 'object') {
    const errObj = payload.error as Record<string, unknown>;
    events.push({ type: 'error', message: String(errObj.message || 'خطای سرویس Gemini') });
    return events;
  }

  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  if (candidates.length > 0 && candidates[0] && typeof candidates[0] === 'object') {
    const content = (candidates[0] as Record<string, unknown>).content as Record<string, unknown> | undefined;
    const parts = Array.isArray(content?.parts) ? content.parts : [];
    for (const rawPart of parts) {
      if (!rawPart || typeof rawPart !== 'object') continue;
      const part = rawPart as Record<string, unknown>;
      if (typeof part.text === 'string' && part.text) {
        if (part.thought === true) {
          events.push({ type: 'reasoning', text: part.text });
        } else {
          events.push({ type: 'delta', text: part.text });
        }
      }
    }
  }

  if (payload.usageMetadata && typeof payload.usageMetadata === 'object') {
    const u = payload.usageMetadata as Record<string, unknown>;
    events.push({
      type: 'usage',
      promptTokens: typeof u.promptTokenCount === 'number' ? u.promptTokenCount : undefined,
      completionTokens: typeof u.candidatesTokenCount === 'number' ? u.candidatesTokenCount : undefined,
      totalTokens: typeof u.totalTokenCount === 'number' ? u.totalTokenCount : undefined,
    });
  }

  return events;
}

/**
 * Extracts <think>...</think> blocks emitted inline by reasoning models (e.g. DeepSeek-R1)
 * into separate `reasoning` and `content` strings. Safe for partial streaming strings.
 */
export function splitThinkTags(rawText: string): { content: string; reasoning: string } {
  if (!rawText.includes('<think>')) {
    return { content: rawText, reasoning: '' };
  }

  const reasoningParts: string[] = [];
  let content = '';
  let cursor = 0;

  while (cursor < rawText.length) {
    const openIdx = rawText.indexOf('<think>', cursor);
    if (openIdx === -1) {
      content += rawText.slice(cursor);
      break;
    }

    content += rawText.slice(cursor, openIdx);
    const innerStart = openIdx + '<think>'.length;
    const closeIdx = rawText.indexOf('</think>', innerStart);

    if (closeIdx === -1) {
      // Unclosed tag while streaming
      reasoningParts.push(rawText.slice(innerStart));
      break;
    }

    reasoningParts.push(rawText.slice(innerStart, closeIdx));
    cursor = closeIdx + '</think>'.length;
  }

  return {
    content: content.replace(/^\n+/, ''),
    reasoning: reasoningParts.join('\n').trim(),
  };
}

/**
 * Stateful incremental SSE chunk buffer that handles split lines across network packets.
 */
export function createSseLineDecoder(onEvent: (eventName: string | undefined, data: string) => void) {
  let buffer = '';
  let currentEvent: string | undefined;
  let dataLines: string[] = [];

  const flush = () => {
    if (dataLines.length > 0) {
      onEvent(currentEvent, dataLines.join('\n'));
      dataLines = [];
      currentEvent = undefined;
    }
  };

  return {
    push(chunk: string) {
      buffer += chunk.replace(/\r\n/g, '\n');
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);

        if (line === '') {
          flush();
        } else if (line.startsWith('event:')) {
          currentEvent = line.slice('event:'.length).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice('data:'.length).trimStart());
        }

        newlineIdx = buffer.indexOf('\n');
      }
    },
    finish() {
      if (buffer.trim().startsWith('data:')) {
        dataLines.push(buffer.trim().slice('data:'.length).trimStart());
      }
      buffer = '';
      flush();
    },
  };
}

/**
 * Extracts model IDs from OpenAI, Anthropic, or Gemini /models JSON responses.
 */
export function extractModelIds(apiFormat: ApiFormat, json: unknown): string[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as Record<string, unknown>;

  if (apiFormat === 'gemini' && Array.isArray(obj.models)) {
    return obj.models
      .map((item) => {
        if (!item || typeof item !== 'object') return '';
        const name = String((item as Record<string, unknown>).name || '');
        return name.replace(/^models\//, '');
      })
      .filter(Boolean);
  }

  if (Array.isArray(obj.data)) {
    return obj.data
      .map((item) => {
        if (typeof item === 'string') return item;
        if (!item || typeof item !== 'object') return '';
        const rec = item as Record<string, unknown>;
        return String(rec.id || rec.name || '');
      })
      .filter(Boolean);
  }

  if (Array.isArray(obj.models)) {
    return obj.models
      .map((item) => {
        if (typeof item === 'string') return item;
        if (!item || typeof item !== 'object') return '';
        const rec = item as Record<string, unknown>;
        return String(rec.id || rec.name || '');
      })
      .filter(Boolean);
  }

  return [];
}
