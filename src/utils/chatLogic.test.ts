import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiEndpoint,
  isBlockedIpAddress,
  redactSecret,
  validateBaseUrl,
} from './urlValidation';
import {
  createSseLineDecoder,
  extractModelIds,
  parseUpstreamSseData,
  splitThinkTags,
} from './sseParser';
import {
  detectTextDirection,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  sanitizeLinkUrl,
} from './markdownParser';
import {
  estimateTokens,
  exportSessionToMarkdown,
  generateChatTitle,
  maskApiKey,
  selectContextMessages,
  validateImportedSessions,
} from './chatHelpers';

test('validateBaseUrl accepts public https endpoints and normalizes trailing slashes', () => {
  const result = validateBaseUrl('https://api.openai.com/v1///');
  assert.equal(result.valid, true);
  assert.equal(result.normalizedUrl, 'https://api.openai.com/v1');
});

test('validateBaseUrl rejects loopback, private, metadata, and non-http protocols', () => {
  assert.equal(validateBaseUrl('http://localhost:11434/v1').valid, false);
  assert.equal(validateBaseUrl('http://127.0.0.1:8000/v1').valid, false);
  assert.equal(validateBaseUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateBaseUrl('http://10.0.0.5/v1').valid, false);
  assert.equal(validateBaseUrl('http://192.168.1.1/v1').valid, false);
  assert.equal(validateBaseUrl('http://172.16.0.1/v1').valid, false);
  assert.equal(validateBaseUrl('file:///etc/passwd').valid, false);
  assert.equal(validateBaseUrl('https://user:pass@api.example.com/v1').valid, false);
  assert.equal(isBlockedIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('::1'), true);
  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
});

test('buildApiEndpoint avoids double version segments and trailing slashes', () => {
  assert.equal(
    buildApiEndpoint('https://api.openai.com/v1/', 'openai', 'chat'),
    'https://api.openai.com/v1/chat/completions'
  );
  assert.equal(
    buildApiEndpoint('https://api.openai.com/v1/chat/completions', 'openai', 'chat'),
    'https://api.openai.com/v1/chat/completions'
  );
  assert.equal(
    buildApiEndpoint('https://api.anthropic.com', 'anthropic', 'chat'),
    'https://api.anthropic.com/v1/messages'
  );
  assert.equal(
    buildApiEndpoint('https://api.anthropic.com/v1', 'anthropic', 'models'),
    'https://api.anthropic.com/v1/models'
  );
  assert.equal(
    buildApiEndpoint('https://generativelanguage.googleapis.com/v1beta', 'gemini', 'chat', 'gemini-2.5-flash', true),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse'
  );
});

test('redactSecret strips sensitive API keys from error messages', () => {
  assert.equal(
    redactSecret('Invalid token sk-test-secret-123456 provided', 'sk-test-secret-123456'),
    'Invalid token *** provided'
  );
});

test('parseUpstreamSseData parses OpenAI, Anthropic, and Gemini stream chunks', () => {
  const oa = parseUpstreamSseData(
    'openai',
    JSON.stringify({
      choices: [{ delta: { reasoning_content: 'فکر', content: 'سلام' } }],
    })
  );
  assert.deepEqual(oa, [
    { type: 'reasoning', text: 'فکر' },
    { type: 'delta', text: 'سلام' },
  ]);

  const ant = parseUpstreamSseData(
    'anthropic',
    JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'درود' } })
  );
  assert.deepEqual(ant, [{ type: 'delta', text: 'درود' }]);

  const gem = parseUpstreamSseData(
    'gemini',
    JSON.stringify({ candidates: [{ content: { parts: [{ text: 'پاسخ' }] } }] })
  );
  assert.deepEqual(gem, [{ type: 'delta', text: 'پاسخ' }]);

  assert.deepEqual(parseUpstreamSseData('openai', '[DONE]'), [{ type: 'done' }]);
});

test('createSseLineDecoder handles fragmented network chunks', () => {
  const received: string[] = [];
  const decoder = createSseLineDecoder((_ev, data) => received.push(data));
  decoder.push('data: {"a":');
  decoder.push('1}\n\ndata: {"b":2}\r\n\r\n');
  decoder.finish();
  assert.deepEqual(received, ['{"a":1}', '{"b":2}']);
});

test('splitThinkTags separates inline reasoning blocks safely including streaming partials', () => {
  const complete = splitThinkTags('<think>بررسی اولیه</think>\nپاسخ نهایی');
  assert.equal(complete.reasoning, 'بررسی اولیه');
  assert.equal(complete.content, 'پاسخ نهایی');

  const partial = splitThinkTags('<think>در حال تحلیل...');
  assert.equal(partial.reasoning, 'در حال تحلیل...');
  assert.equal(partial.content, '');
});

test('extractModelIds reads models across OpenAI and Gemini schemas', () => {
  assert.deepEqual(extractModelIds('openai', { data: [{ id: 'gpt-4o' }, { id: 'o3-mini' }] }), ['gpt-4o', 'o3-mini']);
  assert.deepEqual(extractModelIds('gemini', { models: [{ name: 'models/gemini-2.5-flash' }] }), ['gemini-2.5-flash']);
});

test('markdownParser renders blocks safely and blocks javascript: URLs', () => {
  assert.equal(sanitizeLinkUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeLinkUrl('https://example.com'), 'https://example.com/');

  const inline = parseInlineMarkdown('Click [here](javascript:alert(1)) and **bold**');
  assert.equal(inline.some((n) => n.type === 'link'), false);
  assert.equal(inline.some((n) => n.type === 'bold'), true);

  const blocks = parseMarkdownBlocks('# عنوان\n\n```ts\nconst x = 1;\n```\n\n| نام | سن |\n| --- | --- |\n| علی | 30 |');
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'code');
  assert.equal(blocks[2].type, 'table');
  assert.equal(detectTextDirection('سلام دنیا'), 'rtl');
  assert.equal(detectTextDirection('const value = 42;'), 'ltr');
});

test('chatHelpers handle titles, tokens, context window, masking, export, and import validation', () => {
  assert.equal(generateChatTitle('سلام چطوری؟'), 'سلام چطوری؟');
  assert.ok(estimateTokens('سلام دنیا') > 0);
  assert.equal(maskApiKey('sk-1234567890abcdef'), 'sk-1••••cdef');

  const messages = [
    { id: '1', role: 'user' as const, content: 'one', createdAt: '2026-01-01T00:00:00Z' },
    { id: '2', role: 'assistant' as const, content: 'two', createdAt: '2026-01-01T00:00:01Z' },
    { id: '3', role: 'user' as const, content: 'three', createdAt: '2026-01-01T00:00:02Z' },
  ];
  assert.equal(selectContextMessages(messages, 2).length, 2);
  assert.equal(selectContextMessages(messages, 2)[0].id, '2');

  const md = exportSessionToMarkdown({
    id: 's1',
    title: 'تست',
    messages,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:02Z',
  });
  assert.ok(md.includes('# تست'));
  assert.ok(md.includes('## کاربر'));

  const imported = validateImportedSessions([
    { id: 's1', title: 'Imported', messages: [{ role: 'user', content: 'hi' }] },
  ]);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].messages[0].content, 'hi');
});

import {
  buildMatchSnippet,
  normalizePersianSearch,
  searchSessionsAndMessages,
  splitHighlightSegments,
} from './searchHelpers';
import { buildSummarizePrompt, buildTranslatePrompt } from './toolPrompts';

test('searchHelpers normalize Arabic/Persian variants and match inside messages', () => {
  assert.equal(normalizePersianSearch('كلمات كليدي'), normalizePersianSearch('کلمات کلیدی'));

  const sessions = [
    {
      id: 'c1',
      title: 'گفت‌وگوی برنامه‌نویسی',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      messages: [
        { id: 'm1', role: 'user' as const, content: 'چطور کش کردن را در React پیاده کنیم؟', createdAt: '2026-01-01T00:00:00Z' },
        { id: 'm2', role: 'assistant' as const, content: 'می‌توانید از useMemo یا React Query استفاده کنید.', createdAt: '2026-01-01T00:00:01Z' },
      ],
    },
    {
      id: 'c2',
      title: 'موضوع ادبیات',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      messages: [
        { id: 'm3', role: 'user' as const, content: 'يك بيت شعر درباره بهار بگو', createdAt: '2026-01-01T00:00:00Z' },
      ],
    },
  ];

  const byMessage = searchSessionsAndMessages(sessions, 'React Query', 'messages');
  assert.equal(byMessage.results.length, 1);
  assert.equal(byMessage.results[0].session.id, 'c1');
  assert.equal(byMessage.results[0].messageMatches[0].messageId, 'm2');

  const normalizedMatch = searchSessionsAndMessages(sessions, 'یک بیت', 'all');
  assert.equal(normalizedMatch.results.length, 1);
  assert.equal(normalizedMatch.results[0].session.id, 'c2');

  const snippet = buildMatchSnippet('سلام این یک متن بسیار طولانی درباره React Query است که اینجا آمده.', 'React Query', 12);
  assert.ok(snippet.includes('React Query'));

  const segments = splitHighlightSegments('یک بیت شعر', 'يك');
  assert.equal(segments.some((s) => s.match && s.text === 'یک'), true);
});

test('toolPrompts build structured prompts for text translation, word dictionary, and summarizer', () => {
  const word = buildTranslatePrompt({
    mode: 'word',
    text: 'resilient',
    sourceLang: 'en',
    targetLang: 'fa',
    tone: 'natural',
  });
  assert.ok(word.userPrompt.includes('resilient'));
  assert.ok(word.userPrompt.includes('مترادف'));
  assert.ok(word.chatTitle.includes('resilient'));

  const txt = buildTranslatePrompt({
    mode: 'text',
    text: 'Hello world',
    sourceLang: 'auto',
    targetLang: 'fa',
    tone: 'formal',
  });
  assert.ok(txt.userPrompt.includes('رسمی و اداری'));

  const sum = buildSummarizePrompt('متن آزمایشی', 'short');
  assert.ok(sum.userPrompt.includes('کوتاه'));
});

import { buildUpstreamPayload, resolveTransportMode } from './providerPayload';

test('resolveTransportMode switches to direct browser mode for GitHub Pages builds and hosts', () => {
  assert.equal(resolveTransportMode({ deployTarget: 'github-pages', hostname: 'localhost' }), 'direct');
  assert.equal(resolveTransportMode({ deployTarget: '', hostname: 'user.github.io' }), 'direct');
  assert.equal(resolveTransportMode({ deployTarget: '', hostname: 'localhost' }), 'proxy');
});

test('validateBaseUrl allows local hosts only when allowLocal is explicitly enabled', () => {
  assert.equal(validateBaseUrl('http://localhost:11434/v1').valid, false);
  assert.equal(validateBaseUrl('http://localhost:11434/v1', { allowLocal: true }).valid, true);
  assert.equal(validateBaseUrl('file:///etc/passwd', { allowLocal: true }).valid, false);
});

test('buildUpstreamPayload formats OpenAI, Anthropic, and Gemini chat requests', () => {
  const oa = buildUpstreamPayload('openai', {
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'سلام' }],
    systemPrompt: 'مفید باش',
    stream: true,
  });
  assert.equal(oa.model, 'gpt-4o-mini');
  assert.equal((oa.messages as Array<{ role: string }>)[0].role, 'system');

  const ant = buildUpstreamPayload('anthropic', {
    model: 'claude-3-5-haiku-20241022',
    messages: [{ role: 'user', content: 'درود' }],
    systemPrompt: 'کوتاه پاسخ بده',
    temperature: 1.5,
    stream: false,
  });
  assert.equal(ant.system, 'کوتاه پاسخ بده');
  assert.equal(ant.temperature, 1);

  const gem = buildUpstreamPayload('gemini', {
    model: 'gemini-2.5-flash',
    messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }],
    systemPrompt: 'be concise',
    stream: true,
  });
  assert.equal((gem.contents as Array<{ role: string }>)[1].role, 'model');
  assert.ok(gem.systemInstruction);
});


