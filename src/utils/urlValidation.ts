import type { ApiFormat } from '../types';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'metadata.internal',
]);

/**
 * Checks whether an IPv4 address belongs to loopback, private, link-local,
 * carrier-grade NAT, multicast, or unspecified ranges.
 */
export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

/**
 * Checks whether an IPv6 address (or IPv4-mapped IPv6 address) is loopback,
 * unspecified, unique-local, or link-local.
 */
export function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 unique local
  if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice('::ffff:'.length);
    if (tail.includes('.')) {
      return isPrivateOrReservedIpv4(tail);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }

  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (cleaned.includes(':')) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return false;
}

/**
 * Validates and normalizes a user-supplied API Base URL.
 * Rejects non-http(s) protocols, embedded credentials, loopback/private hosts,
 * and cloud metadata addresses.
 */
export function validateBaseUrl(
  raw: string,
  options?: { allowLocal?: boolean }
): UrlValidationResult {
  const allowLocal = Boolean(options?.allowLocal);
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', error: 'لطفاً آدرس Base URL را وارد کنید.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: '', error: 'فرمت Base URL نامعتبر است. مثال: https://api.openai.com/v1' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, normalizedUrl: '', error: 'تنها پروتکل‌های https:// و http:// مجاز هستند.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, normalizedUrl: '', error: 'نباید نام کاربری یا رمز عبور داخل Base URL قرار گیرد.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { valid: false, normalizedUrl: '', error: 'فرمت Base URL نامعتبر است.' };
  }

  if (!allowLocal) {
    if (
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return { valid: false, normalizedUrl: '', error: 'دسترسی به آدرس‌های محلی یا داخلی مجاز نیست.' };
    }

    if (isBlockedIpAddress(host)) {
      return { valid: false, normalizedUrl: '', error: 'دسترسی به آدرس‌های IP خصوصی یا محلی مجاز نیست.' };
    }
  }

  // Strip query/hash and trailing slashes for predictable endpoint concatenation
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const normalizedUrl = `${parsed.origin}${cleanPath}`;
  return { valid: true, normalizedUrl };
}

/**
 * Safely concatenates a provider Base URL and target endpoint path without
 * duplicating trailing slashes or API version segments (e.g. /v1/v1).
 */
export function buildApiEndpoint(baseUrl: string, apiFormat: ApiFormat, kind: 'models' | 'chat', model?: string, stream = true): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');

  if (apiFormat === 'openai') {
    if (kind === 'models') {
      return clean.endsWith('/models') ? clean : `${clean}/models`;
    }
    if (clean.endsWith('/chat/completions')) {
      return clean;
    }
    return `${clean}/chat/completions`;
  }

  if (apiFormat === 'anthropic') {
    const withVersion = /\/v\d+$/.test(clean) ? clean : `${clean}/v1`;
    return kind === 'models' ? `${withVersion}/models` : `${withVersion}/messages`;
  }

  // Gemini native API
  const withVersion = /\/v\d+(beta)?$/.test(clean) ? clean : `${clean}/v1beta`;
  if (kind === 'models') {
    return `${withVersion}/models`;
  }
  const safeModel = encodeURIComponent((model || 'gemini-2.5-flash').replace(/^models\//, ''));
  return stream
    ? `${withVersion}/models/${safeModel}:streamGenerateContent?alt=sse`
    : `${withVersion}/models/${safeModel}:generateContent`;
}

/**
 * Strips any occurrence of a sensitive secret token from upstream error messages
 * so API keys are never echoed back to logs or the UI.
 */
export function redactSecret(text: string, secret: string): string {
  if (!text) return '';
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join('***');
}
