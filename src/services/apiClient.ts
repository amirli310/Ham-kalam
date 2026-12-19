import type {
  ApiFormat,
  ChatMessage,
  ChatSettings,
  CustomHeaderEntry,
  ProviderProfile,
  StreamEvent,
} from '../types';
import {
  createSseLineDecoder,
  extractModelIds,
  parseUpstreamSseData,
} from '../utils/sseParser';
import {
  buildApiEndpoint,
  redactSecret,
  validateBaseUrl,
} from '../utils/urlValidation';
import {
  buildUpstreamPayload,
  resolveTransportMode,
} from '../utils/providerPayload';

function headersArrayToRecord(entries: CustomHeaderEntry[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of entries) {
    const k = entry.key.trim();
    const v = entry.value.trim();
    if (k && v) out[k] = v;
  }
  return out;
}

function buildDirectAuthHeaders(apiFormat: ApiFormat, apiKey: string): Record<string, string> {
  if (!apiKey) return {};
  if (apiFormat === 'anthropic') {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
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

function formatDirectError(status: number, rawBody: string, apiKey: string): string {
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
    return `مسیر API یا نام مدل پیدا نشد (کد 404).${detail ? ` — ${detail}` : ''}`;
  }
  if (status === 429) {
    return `محدودیت نرخ درخواست یا اعتبار تمام شده است (کد 429).${detail ? ` — ${detail}` : ''}`;
  }
  return `خطا از سرور مقصد (کد ${status}).${detail ? ` — ${detail}` : ''}`;
}

export function getActiveTransportMode(): 'direct' | 'proxy' {
  return resolveTransportMode({
    deployTarget: import.meta.env.VITE_DEPLOY_TARGET,
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  });
}

export interface FetchModelsResult {
  models: string[];
  latencyMs: number;
}

export async function fetchProviderModels(
  profile: Pick<ProviderProfile, 'baseUrl' | 'apiKey' | 'apiFormat' | 'customHeaders'>
): Promise<FetchModelsResult> {
  const mode = getActiveTransportMode();

  if (mode === 'proxy') {
    const res = await fetch('/api/proxy/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: profile.baseUrl,
        apiKey: profile.apiKey,
        apiFormat: profile.apiFormat,
        customHeaders: headersArrayToRecord(profile.customHeaders),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      models?: string[];
      latencyMs?: number;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(data.error || `خطا در دریافت لیست مدل‌ها (کد ${res.status})`);
    }

    return {
      models: Array.isArray(data.models) ? data.models : [],
      latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : 0,
    };
  }

  // Static / GitHub Pages direct browser fetch
  const check = validateBaseUrl(profile.baseUrl, { allowLocal: true });
  if (!check.valid) {
    throw new Error(check.error || 'آدرس Base URL نامعتبر است.');
  }

  const key = profile.apiKey.trim();
  const endpoint = buildApiEndpoint(check.normalizedUrl, profile.apiFormat, 'models');
  const startedAt = Date.now();

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...headersArrayToRecord(profile.customHeaders),
        ...buildDirectAuthHeaders(profile.apiFormat, key),
      },
    });
  } catch {
    throw new Error(
      'اتصال مستقیم از مرورگر برقرار نشد (احتمالاً به دلیل محدودیت CORS در این سرویس یا خطای شبکه). می‌توانید از سرویس‌های سازگار با مرورگر مانند OpenRouter، Groq، DeepSeek یا Gemini استفاده کنید.'
    );
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(formatDirectError(res.status, rawText, key));
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('پاسخ دریافتی از آدرس /models در قالب JSON معتبر نبود.');
  }

  const models = Array.from(new Set(extractModelIds(profile.apiFormat, json))).sort();
  return { models, latencyMs: Date.now() - startedAt };
}

export async function streamChatCompletion(params: {
  profile: ProviderProfile;
  model: string;
  messages: ChatMessage[];
  systemPrompt: string;
  settings: ChatSettings;
  signal: AbortSignal;
  onEvent: (event: StreamEvent) => void;
}): Promise<void> {
  const { profile, model, messages, systemPrompt, settings, signal, onEvent } = params;
  const mode = getActiveTransportMode();

  if (mode === 'proxy') {
    const res = await fetch('/api/proxy/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        baseUrl: profile.baseUrl,
        apiKey: profile.apiKey,
        apiFormat: profile.apiFormat,
        model,
        systemPrompt,
        stream: settings.stream,
        temperature: settings.temperature,
        topP: settings.topP,
        maxTokens: settings.maxTokens,
        customHeaders: headersArrayToRecord(profile.customHeaders),
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        })),
      }),
    });

    if (!res.ok) {
      const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || `خطا در ارتباط با سرور (کد ${res.status})`);
    }

    if (!res.body) {
      throw new Error('پاسخی از سرور دریافت نشد.');
    }

    const reader = res.body.getReader();
    const textDecoder = new TextDecoder();
    const sseDecoder = createSseLineDecoder((_eventName, data) => {
      const trimmed = data.trim();
      if (!trimmed) return;
      try {
        const ev = JSON.parse(trimmed) as StreamEvent;
        onEvent(ev);
      } catch {
        // Ignore malformed chunk gracefully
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
    return;
  }

  // Static / GitHub Pages direct browser streaming fetch
  const check = validateBaseUrl(profile.baseUrl, { allowLocal: true });
  if (!check.valid) {
    throw new Error(check.error || 'آدرس Base URL نامعتبر است.');
  }
  const key = profile.apiKey.trim();
  if (!key) {
    throw new Error('لطفاً ابتدا کلید API خود را در تنظیمات اتصال وارد کنید.');
  }

  const endpoint = buildApiEndpoint(check.normalizedUrl, profile.apiFormat, 'chat', model, settings.stream);
  const payload = buildUpstreamPayload(profile.apiFormat, {
    model,
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
      attachments: m.attachments,
    })),
    systemPrompt,
    temperature: settings.temperature,
    topP: settings.topP,
    maxTokens: settings.maxTokens,
    stream: settings.stream,
  });

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: settings.stream ? 'text/event-stream, application/json' : 'application/json',
        ...headersArrayToRecord(profile.customHeaders),
        ...buildDirectAuthHeaders(profile.apiFormat, key),
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new Error(
      'اتصال مستقیم از مرورگر برقرار نشد (احتمالاً محدودیت CORS در این سرویس یا خطای شبکه). لطفاً سرویس‌های سازگار با مرورگر یا یک درگاه دارای CORS را انتخاب کنید.'
    );
  }

  if (!res.ok) {
    const rawErr = await res.text();
    throw new Error(formatDirectError(res.status, rawErr, key));
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!settings.stream || !contentType.includes('text/event-stream') || !res.body) {
    const rawJson = await res.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('پاسخ دریافتی از سرور مقصد نامعتبر بود.');
    }
    if (profile.apiFormat === 'anthropic' && parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.content)) {
        for (const block of obj.content) {
          if (!block || typeof block !== 'object') continue;
          const b = block as Record<string, unknown>;
          if (b.type === 'thinking' && typeof b.thinking === 'string') {
            onEvent({ type: 'reasoning', text: b.thinking });
          } else if (b.type === 'text' && typeof b.text === 'string') {
            onEvent({ type: 'delta', text: b.text });
          }
        }
      }
      if (obj.usage && typeof obj.usage === 'object') {
        const u = obj.usage as Record<string, unknown>;
        onEvent({
          type: 'usage',
          promptTokens: typeof u.input_tokens === 'number' ? u.input_tokens : undefined,
          completionTokens: typeof u.output_tokens === 'number' ? u.output_tokens : undefined,
        });
      }
    } else {
      for (const ev of parseUpstreamSseData(profile.apiFormat, JSON.stringify(parsed))) {
        onEvent(ev);
      }
    }
    onEvent({ type: 'done' });
    return;
  }

  const reader = res.body.getReader();
  const textDecoder = new TextDecoder();
  let sentDone = false;

  const sseDecoder = createSseLineDecoder((eventName, data) => {
    const events = parseUpstreamSseData(profile.apiFormat, data, eventName);
    for (const ev of events) {
      if (ev.type === 'error') {
        onEvent({ type: 'error', message: redactSecret(ev.message, key) });
      } else if (ev.type === 'done') {
        if (!sentDone) {
          sentDone = true;
          onEvent(ev);
        }
      } else {
        onEvent(ev);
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
    onEvent({ type: 'done' });
  }
}
