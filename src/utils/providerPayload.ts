import type { ApiFormat } from '../types';

export interface PayloadAttachment {
  name?: string;
  mimeType?: string;
  kind?: 'image' | 'text';
  dataUrl?: string;
  textContent?: string;
}

export interface PayloadMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: PayloadAttachment[];
}

export function parseImageDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
}

export function buildTextWithFileAttachments(content: string, attachments?: PayloadAttachment[]): string {
  const textFiles = (attachments || []).filter((a) => a.kind === 'text' && typeof a.textContent === 'string');
  if (textFiles.length === 0) return content;
  const blocks = textFiles.map(
    (f) => `\n\n--- فایل پیوست: ${f.name || 'attachment'} ---\n${f.textContent?.slice(0, 60_000)}\n--- پایان فایل ---`
  );
  return `${content}${blocks.join('')}`;
}

/**
 * Builds the request JSON body for OpenAI-compatible, Anthropic Messages, or Gemini native APIs.
 * Shared between the server-side proxy and the static GitHub Pages direct browser client.
 */
export function buildUpstreamPayload(
  apiFormat: ApiFormat,
  params: {
    model: string;
    messages: PayloadMessage[];
    systemPrompt?: string;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    stream: boolean;
  }
): Record<string, unknown> {
  const { model, messages, systemPrompt, temperature, topP, maxTokens, stream } = params;

  if (apiFormat === 'openai') {
    const formatted: Array<Record<string, unknown>> = [];
    if (systemPrompt?.trim()) {
      formatted.push({ role: 'system', content: systemPrompt.trim() });
    }
    for (const msg of messages) {
      const fullText = buildTextWithFileAttachments(msg.content || '', msg.attachments);
      const images = (msg.attachments || []).filter(
        (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && parseImageDataUrl(a.dataUrl)
      );
      if (msg.role === 'user' && images.length > 0) {
        const parts: Array<Record<string, unknown>> = [];
        if (fullText) parts.push({ type: 'text', text: fullText });
        for (const img of images) {
          parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
        }
        formatted.push({ role: msg.role, content: parts });
      } else {
        formatted.push({ role: msg.role, content: fullText });
      }
    }

    const body: Record<string, unknown> = {
      model,
      messages: formatted,
      stream,
    };
    if (typeof temperature === 'number') body.temperature = temperature;
    if (typeof topP === 'number') body.top_p = topP;
    if (typeof maxTokens === 'number') body.max_tokens = maxTokens;
    if (stream) body.stream_options = { include_usage: true };
    return body;
  }

  if (apiFormat === 'anthropic') {
    const formatted: Array<Record<string, unknown>> = [];
    for (const msg of messages) {
      if (msg.role === 'system') continue;
      const fullText = buildTextWithFileAttachments(msg.content || '', msg.attachments);
      const images = (msg.attachments || []).filter(
        (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && parseImageDataUrl(a.dataUrl)
      );
      if (msg.role === 'user' && images.length > 0) {
        const parts: Array<Record<string, unknown>> = [];
        for (const img of images) {
          const parsedImg = parseImageDataUrl(img.dataUrl!);
          if (parsedImg) {
            parts.push({
              type: 'image',
              source: {
                type: 'base64',
                media_type: parsedImg.mimeType,
                data: parsedImg.base64,
              },
            });
          }
        }
        if (fullText) parts.push({ type: 'text', text: fullText });
        formatted.push({ role: msg.role, content: parts });
      } else {
        formatted.push({ role: msg.role, content: fullText });
      }
    }

    const body: Record<string, unknown> = {
      model,
      messages: formatted,
      max_tokens: typeof maxTokens === 'number' ? maxTokens : 4096,
      stream,
    };
    if (systemPrompt?.trim()) body.system = systemPrompt.trim();
    if (typeof temperature === 'number') body.temperature = Math.min(temperature, 1);
    if (typeof topP === 'number') body.top_p = topP;
    return body;
  }

  // Gemini native API
  const contents: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    const fullText = buildTextWithFileAttachments(msg.content || '', msg.attachments);
    const parts: Array<Record<string, unknown>> = [];
    if (fullText) parts.push({ text: fullText });
    for (const att of msg.attachments || []) {
      if (att.kind === 'image' && typeof att.dataUrl === 'string') {
        const parsedImg = parseImageDataUrl(att.dataUrl);
        if (parsedImg) {
          parts.push({
            inlineData: {
              mimeType: parsedImg.mimeType,
              data: parsedImg.base64,
            },
          });
        }
      }
    }
    if (parts.length > 0) {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  const generationConfig: Record<string, unknown> = {};
  if (typeof temperature === 'number') generationConfig.temperature = temperature;
  if (typeof topP === 'number') generationConfig.topP = topP;
  if (typeof maxTokens === 'number') generationConfig.maxOutputTokens = maxTokens;

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };
  if (systemPrompt?.trim()) {
    body.systemInstruction = { parts: [{ text: systemPrompt.trim() }] };
  }
  return body;
}

export function extractNonStreamEventsFromJson(
  apiFormat: ApiFormat,
  json: unknown,
  parseOpenAiOrGemini: (apiFormat: ApiFormat, dataStr: string) => Array<{ type: string; [key: string]: unknown }>
) {
  if (!json || typeof json !== 'object') return [];
  const obj = json as Record<string, unknown>;

  if (apiFormat === 'anthropic') {
    const events: Array<{ type: 'reasoning' | 'delta' | 'usage'; text?: string; promptTokens?: number; completionTokens?: number }> = [];
    if (Array.isArray(obj.content)) {
      for (const block of obj.content) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'thinking' && typeof b.thinking === 'string') {
          events.push({ type: 'reasoning', text: b.thinking });
        } else if (b.type === 'text' && typeof b.text === 'string') {
          events.push({ type: 'delta', text: b.text });
        }
      }
    }
    if (obj.usage && typeof obj.usage === 'object') {
      const u = obj.usage as Record<string, unknown>;
      events.push({
        type: 'usage',
        promptTokens: typeof u.input_tokens === 'number' ? u.input_tokens : undefined,
        completionTokens: typeof u.output_tokens === 'number' ? u.output_tokens : undefined,
      });
    }
    return events;
  }

  return parseOpenAiOrGemini(apiFormat, JSON.stringify(obj));
}

export function resolveTransportMode(params: {
  deployTarget?: string;
  hostname?: string;
}): 'direct' | 'proxy' {
  if (params.deployTarget === 'github-pages' || params.deployTarget === 'static') {
    return 'direct';
  }
  if (params.hostname && params.hostname.toLowerCase().endsWith('.github.io')) {
    return 'direct';
  }
  return 'proxy';
}
