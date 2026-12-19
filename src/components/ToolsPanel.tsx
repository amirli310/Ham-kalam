import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  FileText,
  Languages,
  Loader2,
  MessageSquarePlus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage, ChatSettings, ProviderProfile } from '../types';
import { streamChatCompletion } from '../services/apiClient';
import { createId } from '../utils/chatHelpers';
import { splitThinkTags } from '../utils/sseParser';
import {
  CODE_TOOL_MODES,
  REWRITE_MODES,
  SUMMARY_LENGTHS,
  TARGET_LANGUAGES,
  TRANSLATION_LANGUAGES,
  TRANSLATION_TONES,
  buildCodeToolPrompt,
  buildRewritePrompt,
  buildSummarizePrompt,
  buildTranslatePrompt,
  type CodeToolModeId,
  type RewriteModeId,
  type SummaryLengthId,
  type ToolId,
  type TranslateMode,
  type TranslationToneId,
} from '../utils/toolPrompts';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface ToolHistoryItem {
  id: string;
  tool: ToolId;
  inputPreview: string;
  output: string;
  label: string;
  createdAt: string;
}

const HISTORY_KEY = 'hamkalam_tool_history_v1';

function loadToolHistory(): ToolHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

function saveToolHistory(items: ToolHistoryItem[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 15)));
  } catch {
    // ignore storage errors
  }
}

interface ToolsPanelProps {
  open: boolean;
  initialTool?: ToolId;
  initialInput?: string;
  onClose: () => void;
  activeProfile: ProviderProfile;
  settings: ChatSettings;
  onOpenSettings: () => void;
  onSendToChat: (title: string, userPrompt: string, assistantOutput: string) => void;
}

export function ToolsPanel({
  open,
  initialTool = 'translate',
  initialInput = '',
  onClose,
  activeProfile,
  settings,
  onOpenSettings,
  onSendToChat,
}: ToolsPanelProps) {
  const [tool, setTool] = useState<ToolId>(initialTool);
  const [inputText, setInputText] = useState(initialInput);
  const [outputText, setOutputText] = useState('');
  const [lastPrompt, setLastPrompt] = useState<{ title: string; user: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<ToolHistoryItem[]>(() => loadToolHistory());

  // Translator options
  const [translateMode, setTranslateMode] = useState<TranslateMode>('text');
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState('fa');
  const [tone, setTone] = useState<TranslationToneId>('natural');

  // Other tools options
  const [summaryLength, setSummaryLength] = useState<SummaryLengthId>('short');
  const [rewriteMode, setRewriteMode] = useState<RewriteModeId>('polish');
  const [codeMode, setCodeMode] = useState<CodeToolModeId>('explain');

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setTool(initialTool);
      if (initialInput) {
        setInputText(initialInput);
        setOutputText('');
        setError(null);
      }
    } else {
      abortRef.current?.abort();
    }
  }, [open, initialTool, initialInput]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    saveToolHistory(history);
  }, [history]);

  if (!open) return null;

  const hasApiKey = Boolean(activeProfile.apiKey.trim());

  const handleSwapLanguages = () => {
    if (sourceLang === 'auto') {
      // Flip target <-> English/Persian naturally
      setSourceLang(targetLang);
      setTargetLang(targetLang === 'fa' ? 'en' : 'fa');
    } else {
      const prevSrc = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(prevSrc);
    }
  };

  const handleRun = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError('لطفاً ابتدا متن یا واژه مورد نظر را وارد کنید.');
      return;
    }

    if (!hasApiKey) {
      setError('برای اجرای این ابزار، ابتدا Base URL و کلید API خود را در تنظیمات ثبت کنید.');
      return;
    }

    const built =
      tool === 'translate'
        ? buildTranslatePrompt({ mode: translateMode, text: trimmed, sourceLang, targetLang, tone })
        : tool === 'summarize'
          ? buildSummarizePrompt(trimmed, summaryLength)
          : tool === 'rewrite'
            ? buildRewritePrompt(trimmed, rewriteMode)
            : buildCodeToolPrompt(trimmed, codeMode);

    setError(null);
    setOutputText('');
    setLastPrompt({ title: built.chatTitle, user: built.userPrompt });
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let raw = '';
    const tempMsg: ChatMessage = {
      id: createId('tool'),
      role: 'user',
      content: built.userPrompt,
      createdAt: new Date().toISOString(),
    };

    try {
      await streamChatCompletion({
        profile: activeProfile,
        model: activeProfile.defaultModel.trim() || 'gpt-4o-mini',
        messages: [tempMsg],
        systemPrompt: built.systemPrompt,
        settings: { ...settings, stream: true },
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'delta') {
            raw += ev.text;
            setOutputText(splitThinkTags(raw).content);
          } else if (ev.type === 'error') {
            setError(ev.message);
          }
        },
      });

      const finalOutput = splitThinkTags(raw).content.trim();
      if (finalOutput) {
        const entry: ToolHistoryItem = {
          id: createId('hist'),
          tool,
          inputPreview: trimmed.replace(/\s+/g, ' ').slice(0, 60),
          output: finalOutput,
          label: built.chatTitle,
          createdAt: new Date().toISOString(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, 15));
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرویس هوش مصنوعی.');
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const handleCopy = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const toolItems: Array<{ id: ToolId; label: string; icon: typeof Languages }> = [
    { id: 'translate', label: 'ترجمه و واژه‌نامه', icon: Languages },
    { id: 'summarize', label: 'خلاصه‌ساز', icon: FileText },
    { id: 'rewrite', label: 'ویرایش و بازنویسی', icon: Sparkles },
    { id: 'code', label: 'ابزار کد', icon: Code2 },
  ];

  const primaryActionLabel =
    tool === 'translate'
      ? translateMode === 'word'
        ? 'یافتن معنی واژه'
        : 'ترجمه متن'
      : tool === 'summarize'
        ? 'خلاصه‌سازی'
        : tool === 'rewrite'
          ? 'بازنویسی متن'
          : 'بررسی کد';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tools-modal-title"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0F172A]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <h2 id="tools-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
              ابزارهای سریع
            </h2>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              · {activeProfile.defaultModel || 'مدل فعال'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن ابزارها"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tool tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          {toolItems.map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTool(item.id);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-800 dark:text-teal-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Tool-specific controls */}
          {tool === 'translate' && (
            <div className="space-y-3">
              {/* Text vs Word mode */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setTranslateMode('text')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      translateMode === 'text'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span>ترجمه متن</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranslateMode('word')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      translateMode === 'word'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>واژه‌نامه و معنی کلمه</span>
                  </button>
                </div>

                {translateMode === 'text' && (
                  <select
                    aria-label="لحن ترجمه"
                    value={tone}
                    onChange={(e) => setTone(e.target.value as TranslationToneId)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {TRANSLATION_TONES.map((t) => (
                      <option key={t.id} value={t.id}>
                        لحن: {t.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Language pair */}
              <div className="flex items-center gap-2">
                <select
                  aria-label="زبان مبدأ"
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {TRANSLATION_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      از: {l.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleSwapLanguages}
                  title="جابه‌جایی زبان مبدأ و مقصد"
                  aria-label="جابه‌جایی زبان‌ها"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>

                <select
                  aria-label="زبان مقصد"
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      به: {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {tool === 'summarize' && (
            <div className="flex flex-wrap gap-1.5">
              {SUMMARY_LENGTHS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSummaryLength(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    summaryLength === opt.id
                      ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {tool === 'rewrite' && (
            <div className="flex flex-wrap gap-1.5">
              {REWRITE_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRewriteMode(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    rewriteMode === opt.id
                      ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {tool === 'code' && (
            <div className="flex flex-wrap gap-1.5">
              {CODE_TOOL_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCodeMode(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    codeMode === opt.id
                      ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={tool === 'translate' && translateMode === 'word' ? 2 : 4}
              dir={tool === 'code' ? 'ltr' : 'auto'}
              aria-label="متن ورودی ابزار"
              placeholder={
                tool === 'translate'
                  ? translateMode === 'word'
                    ? 'یک کلمه یا اصطلاح وارد کنید (مثلاً: resilient یا پایدار)...'
                    : 'متن خود را برای ترجمه اینجا بنویسید یا بچسبانید...'
                  : tool === 'summarize'
                    ? 'متن طولانی یا مقاله را برای خلاصه‌سازی وارد کنید...'
                    : tool === 'rewrite'
                      ? 'متنی که می‌خواهید ویرایش یا خوش‌خوان‌تر شود را وارد کنید...'
                      : 'کد مورد نظر را اینجا قرار دهید...'
              }
              className={`w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
                tool === 'code' ? 'font-mono text-xs' : ''
              }`}
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>توقف</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRun}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <span>{primaryActionLabel}</span>
                  </button>
                )}

                {inputText && !isRunning && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputText('');
                      setOutputText('');
                      setError(null);
                    }}
                    className="rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    پاک کردن
                  </button>
                )}
              </div>

              {!hasApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="text-xs font-medium text-amber-700 underline underline-offset-2 hover:text-amber-800 dark:text-amber-300"
                >
                  کلید API تنظیم نشده است
                </button>
              )}
            </div>
          </div>

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs leading-relaxed text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Output */}
          {(outputText || isRunning) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2 dark:border-slate-800">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />}
                  <span>نتیجه</span>
                </span>
                {outputText && !isRunning && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'کپی شد' : 'کپی'}</span>
                    </button>
                    {lastPrompt && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToChat(lastPrompt.title, lastPrompt.user, outputText);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>ادامه در گفت‌وگو</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              {outputText ? (
                <MarkdownRenderer content={outputText} />
              ) : (
                <div className="py-2 text-xs text-slate-500 dark:text-slate-400">در حال پردازش…</div>
              )}
            </div>
          )}

          {/* Recent Tool History */}
          {history.length > 0 && (
            <div className="pt-2">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  آخرین استفاده‌ها
                </span>
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                  پاک کردن تاریخچه
                </button>
              </div>
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                {history.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTool(item.tool);
                      setInputText(item.inputPreview);
                      setOutputText(item.output);
                      setError(null);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {item.label}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.inputPreview}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
