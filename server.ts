import dns from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import {
  buildApiEndpoint,
  isBlockedIpAddress,
  redactSecret,
  validateBaseUrl,
} from './src/utils/urlValidation.ts';
import {
  createSseLineDecoder,
  extractModelIds,
  parseUpstreamSseData,
} from './src/utils/sseParser.ts';
import type { ApiFormat, StreamEvent } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const UPSTREAM_TIMEOUT_MS = 90_000;
const MAX_MESSAGES = 200;

const BLOCKED_CUSTOM_HEADER_NAMES = new Set([
  'host',
  'cookie',
  'set-cookie',
  'content-length',
  'content-type',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'origin',
  'referer',
  'authorization',
  'x-api-key',
  'x-goog-api-key',
  'forwarded',
]);

function isValidApiFormat(value: unknown): value is ApiFormat {
  return value === 'openai' || value === 'anthropic' || value === 'gemini';
}

function sanitizeCustomHeaders(rawHeaders: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!rawHeaders || typeof rawHeaders !== 'object' || Array.isArray(rawHeaders)) {
    return result;
  }
  const entries = Object.entries(rawHeaders as Record<string, unknown>).slice(0, 12);
  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.trim().toLowerCase();
    if (!key || !/^[a-z0-9-]+$/.test(key)) continue;
    if (
      BLOCKED_CUSTOM_HEADER_NAMES.has(key) ||
      key.startsWith('x-forwarded-') ||
      key.startsWith('proxy-') ||
      key.startsWith('sec-')
    ) {
      continue;
    }
    const val = String(rawValue ?? '').replace(/[\r\n]/g, '').trim().slice(0, 512);
    if (val) {
      result[rawKey.trim()] = val;
    }
  }
  return result;
}

/**
 * Verifies DNS resolution for a validated baseUrl does not point to private,
 * loopback, or link-local metadata IP addresses.
 */
async function ensurePublicDns(urlStr: string): Promise<void> {
  const parsed = new URL(urlStr);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  // Literal IP already validated by validateBaseUrl
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    if (isBlockedIpAddress(host)) {
      throw new Error('دسترسی به آدرس‌های IP خصوصی یا محلی مجاز نیست.');
    }
    return;
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('آدرس سرور (DNS) پیدا نشد. لطفاً Base URL را بررسی کنید.');
  }

  if (!records || records.length === 0) {
    throw new Error('آدرس سرور (DNS) معتبر نیست.');
  }

  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error('دامنه وارد شده به یک IP داخلی یا غیرمجاز اشاره می‌کند.');
    }
  }
}

function buildAuthHeaders(apiFormat: ApiFormat, apiKey: string): Record<string, string> {
  if (!apiKey) return {};
  if (apiFormat === 'anthropic') {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    };
  }
  if (apiFormat === 'gemini') {
    return {
      'x-goog-api-key': apiKey,
    };
  }
  return {
    Authorization: `Bearer ${apiKey}`,
  };
}

interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  kind?: 'image' | 'text';
  dataUrl?: string;
  textContent?: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: IncomingAttachment[];
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
}

function buildTextWithFileAttachments(content: string, attachments?: IncomingAttachment[]): string {
  const textFiles = (attachments || []).filter((a) => a.kind === 'text' && typeof a.textContent === 'string');
  if (textFiles.length === 0) return content;
  const blocks = textFiles.map(
    (f) => `\n\n--- فایل پیوست: ${f.name || 'attachment'} ---\n${f.textContent?.slice(0, 60_000)}\n--- پایان فایل ---`
  );
  return `${content}${blocks.join('')}`;
}

function buildUpstreamPayload(
  apiFormat: ApiFormat,
  params: {
    model: string;
    messages: IncomingMessage[];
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
        (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && parseDataUrl(a.dataUrl)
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
        (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && parseDataUrl(a.dataUrl)
      );
      if (msg.role === 'user' && images.length > 0) {
        const parts: Array<Record<string, unknown>> = [];
        for (const img of images) {
          const parsedImg = parseDataUrl(img.dataUrl!);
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
        const parsedImg = parseDataUrl(att.dataUrl);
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

function extractNonStreamEvents(apiFormat: ApiFormat, json: unknown): StreamEvent[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as Record<string, unknown>;

  if (apiFormat === 'anthropic') {
    const events: StreamEvent[] = [];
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

  return parseUpstreamSseData(apiFormat, JSON.stringify(obj));
}

function formatUpstreamError(status: number, rawBody: string, apiKey: string): string {
  const safeBody = redactSecret(rawBody, apiKey).slice(0, 400);
  let detail = '';
  try {
    const parsed = JSON.parse(safeBody) as Record<string, unknown>;
    if (parsed.error && typeof parsed.error === 'object') {
      detail = String((parsed.error as Record<string, unknown>).message || '');
    } else if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (typeof parsed.message === 'string') {
      detail = parsed.message;
    }
  } catch {
    detail = safeBody.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (status === 401 || status === 403) {
    return `کلید API نامعتبر است یا دسترسی لازم را ندارد (کد ${status}).${detail ? ` — ${detail}` : ''}`;
  }
  if (status === 404) {
    return `مسیر API یا نام مدل پیدا نشد (کد 404). لطفاً Base URL و مدل را بررسی کنید.${detail ? ` — ${detail}` : ''}`;
  }
  if (status === 429) {
    return `محدودیت نرخ درخواست یا اعتبار تمام شده است (کد 429).${detail ? ` — ${detail}` : ''}`;
  }
  return `خطا از سرور مقصد (کد ${status}).${detail ? ` — ${detail}` : ''}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  // Basic security headers (never set X-Frame-Options because preview uses iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Fetch available models & test connection
  app.post('/api/proxy/models', async (req, res) => {
    const { baseUrl, apiKey, apiFormat, customHeaders } = (req.body || {}) as {
      baseUrl?: unknown;
      apiKey?: unknown;
      apiFormat?: unknown;
      customHeaders?: unknown;
    };

    const format: ApiFormat = isValidApiFormat(apiFormat) ? apiFormat : 'openai';
    const key = typeof apiKey === 'string' ? apiKey.trim() : '';
    const urlCheck = validateBaseUrl(typeof baseUrl === 'string' ? baseUrl : '');
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error || 'آدرس Base URL نامعتبر است.' });
      return;
    }

    try {
      await ensurePublicDns(urlCheck.normalizedUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'آدرس سرور غیرمجاز است.' });
      return;
    }

    const endpoint = buildApiEndpoint(urlCheck.normalizedUrl, format, 'models');
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);

    try {
      const upstreamRes = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...sanitizeCustomHeaders(customHeaders),
          ...buildAuthHeaders(format, key),
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        res.status(400).json({ error: 'تغییر مسیر (Redirect) توسط سرور مقصد پشتیبانی نمی‌شود. لطفاً Base URL نهایی را وارد کنید.' });
        return;
      }

      const rawText = await upstreamRes.text();
      if (!upstreamRes.ok) {
        res.status(upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502).json({
          error: formatUpstreamError(upstreamRes.status, rawText, key),
        });
        return;
      }

      let json: unknown;
      try {
        json = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'پاسخ دریافتی از آدرس /models در قالب JSON معتبر نبود.' });
        return;
      }

      const models = Array.from(new Set(extractModelIds(format, json))).sort();
      res.json({
        models,
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({ error: 'زمان انتظار برای پاسخ سرور مقصد به پایان رسید.' });
        return;
      }
      res.status(502).json({ error: 'امکان برقراری ارتباط با سرور مقصد وجود ندارد. آدرس Base URL را بررسی کنید.' });
    } finally {
      clearTimeout(timer);
    }
  });

  // Chat completion proxy with unified SSE streaming
  app.post('/api/proxy/chat', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const format: ApiFormat = isValidApiFormat(body.apiFormat) ? body.apiFormat : 'openai';
    const key = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.slice(0, 32_000) : '';
    const stream = body.stream !== false;

    const urlCheck = validateBaseUrl(typeof body.baseUrl === 'string' ? body.baseUrl : '');
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error || 'آدرس Base URL نامعتبر است.' });
      return;
    }

    if (!key) {
      res.status(400).json({ error: 'لطفاً ابتدا کلید API خود را در تنظیمات اتصال وارد کنید.' });
      return;
    }

    if (!model) {
      res.status(400).json({ error: 'لطفاً نام مدل را انتخاب یا وارد کنید.' });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'پیامی برای ارسال وجود ندارد.' });
      return;
    }

    if (body.messages.length > MAX_MESSAGES) {
      res.status(400).json({ error: 'تعداد پیام‌های ارسالی بیش از حد مجاز است.' });
      return;
    }

    const sanitizedMessages: IncomingMessage[] = [];
    for (const rawMsg of body.messages) {
      if (!rawMsg || typeof rawMsg !== 'object') continue;
      const m = rawMsg as Record<string, unknown>;
      const role = m.role === 'user' || m.role === 'assistant' || m.role === 'system' ? m.role : null;
      if (!role) continue;
      const content = typeof m.content === 'string' ? m.content : '';
      const attachments = Array.isArray(m.attachments) ? (m.attachments as IncomingAttachment[]).slice(0, 8) : undefined;
      sanitizedMessages.push({ role, content, attachments });
    }

    if (sanitizedMessages.length === 0) {
      res.status(400).json({ error: 'پیام معتبری برای ارسال وجود ندارد.' });
      return;
    }

    const temperature =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(2, Math.max(0, body.temperature))
        : undefined;
    const topP =
      typeof body.topP === 'number' && Number.isFinite(body.topP)
        ? Math.min(1, Math.max(0, body.topP))
        : undefined;
    const maxTokens =
      typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)
        ? Math.min(131_072, Math.max(1, Math.round(body.maxTokens)))
        : undefined;

    try {
      await ensurePublicDns(urlCheck.normalizedUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'آدرس سرور غیرمجاز است.' });
      return;
    }

    const endpoint = buildApiEndpoint(urlCheck.normalizedUrl, format, 'chat', model, stream);
    const upstreamPayload = buildUpstreamPayload(format, {
      model,
      messages: sanitizedMessages,
      systemPrompt,
      temperature,
      topP,
      maxTokens,
      stream,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    req.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const upstreamRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: stream ? 'text/event-stream, application/json' : 'application/json',
          ...sanitizeCustomHeaders(body.customHeaders),
          ...buildAuthHeaders(format, key),
        },
        body: JSON.stringify(upstreamPayload),
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        res.status(400).json({ error: 'تغییر مسیر (Redirect) توسط سرور مقصد مجاز نیست. لطفاً آدرس دقیق Base URL را وارد کنید.' });
        return;
      }

      if (!upstreamRes.ok) {
        const rawErr = await upstreamRes.text();
        res.status(upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502).json({
          error: formatUpstreamError(upstreamRes.status, rawErr, key),
        });
        return;
      }

      // Prepare unified SSE response headers
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const writeEvent = (ev: StreamEvent) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(ev)}\n\n`);
        }
      };

      const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
      if (!stream || !contentType.includes('text/event-stream') || !upstreamRes.body) {
        const rawJson = await upstreamRes.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawJson);
        } catch {
          writeEvent({ type: 'error', message: 'پاسخ دریافتی از سرور مقصد نامعتبر بود.' });
          writeEvent({ type: 'done' });
          res.end();
          return;
        }
        const events = extractNonStreamEvents(format, parsed);
        for (const ev of events) writeEvent(ev);
        writeEvent({ type: 'done' });
        res.end();
        return;
      }

      const reader = upstreamRes.body.getReader();
      const textDecoder = new TextDecoder();
      let sentDone = false;

      const sseDecoder = createSseLineDecoder((eventName, data) => {
        const events = parseUpstreamSseData(format, data, eventName);
        for (const ev of events) {
          if (ev.type === 'error') {
            writeEvent({ type: 'error', message: redactSecret(ev.message, key) });
          } else if (ev.type === 'done') {
            if (!sentDone) {
              sentDone = true;
              writeEvent(ev);
            }
          } else {
            writeEvent(ev);
          }
        }
      });

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          sseDecoder.push(textDecoder.decode(value, { stream: true }));
        }
      }
      sseDecoder.push(textDecoder.decode());
      sseDecoder.finish();

      if (!sentDone) {
        writeEvent({ type: 'done' });
      }
      res.end();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (!res.headersSent) {
          res.status(504).json({ error: 'زمان انتظار برای پاسخ سرور مقصد به پایان رسید یا درخواست لغو شد.' });
        } else if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'error', message: 'درخواست متوقف شد یا زمان آن به پایان رسید.' })}\n\n`);
          res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
          res.end();
        }
        return;
      }

      if (!res.headersSent) {
        res.status(502).json({ error: 'امکان برقراری ارتباط با سرور مقصد وجود ندارد.' });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: 'ارتباط با سرور مقصد قطع شد.' })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.end();
      }
    } finally {
      clearTimeout(timer);
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
