import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  FileText,
  Languages,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../types';
import { detectTextDirection } from '../utils/markdownParser';
import { formatDuration, formatFileSize, formatPersianTime } from '../utils/chatHelpers';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageItemProps {
  message: ChatMessage;
  isLastAssistant: boolean;
  highlighted?: boolean;
  onEditUserMessage: (id: string, newContent: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onDelete: (id: string) => void;
  onTranslateMessage: (text: string) => void;
  onOpenSettings: () => void;
}

export function MessageItem({
  message,
  isLastAssistant,
  highlighted = false,
  onEditUserMessage,
  onRegenerate,
  onDelete,
  onTranslateMessage,
  onOpenSettings,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [showReasoning, setShowReasoning] = useState(false);

  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setIsEditing(false);
    onEditUserMessage(message.id, trimmed);
  };

  if (isUser) {
    const dir = detectTextDirection(message.content);
    return (
      <article
        id={`msg-${message.id}`}
        className={`group flex flex-col items-start gap-1.5 rounded-2xl transition-colors duration-500 ${
          highlighted ? 'bg-teal-100/60 p-2 -m-2 dark:bg-teal-900/30' : ''
        }`}
        aria-label="پیام کاربر"
      >
        <div className="w-full max-w-[88%] sm:max-w-[78%] self-start">
          {isEditing ? (
            <div className="rounded-xl border border-teal-600 bg-white p-3 dark:border-teal-500 dark:bg-slate-900">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={Math.min(8, Math.max(2, draft.split('\n').length))}
                aria-label="ویرایش پیام"
                className="w-full resize-y bg-transparent text-[15px] leading-relaxed text-slate-900 focus:outline-none dark:text-slate-100"
              />
              <div className="mt-2.5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setIsEditing(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  ذخیره و ارسال دوباره
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl rounded-tr-sm border border-slate-200/80 bg-white px-4 py-3 text-slate-900 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100">
              {message.attachments && message.attachments.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {message.attachments.map((att) =>
                    att.kind === 'image' && att.dataUrl ? (
                      <img
                        key={att.id}
                        src={att.dataUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="h-24 w-24 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                      />
                    ) : (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        <span className="max-w-[160px] truncate" dir="ltr">
                          {att.name}
                        </span>
                        <span className="text-slate-400 tabular-nums">{formatFileSize(att.size)}</span>
                      </div>
                    )
                  )}
                </div>
              )}

              {message.content && (
                <p dir={dir} className="whitespace-pre-wrap break-words text-[15px] leading-[1.75]">
                  {message.content}
                </p>
              )}
            </div>
          )}

          {!isEditing && (
            <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>شما</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatPersianTime(message.createdAt)}</span>
              <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 mr-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  title="کپی پیام"
                  aria-label="کپی پیام کاربر"
                  className="rounded p-1 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setIsEditing(true);
                  }}
                  title="ویرایش و ارسال مجدد"
                  aria-label="ویرایش پیام کاربر"
                  className="rounded p-1 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onTranslateMessage(message.content)}
                  title="ترجمه پیام"
                  aria-label="ترجمه پیام کاربر"
                  className="rounded p-1 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Languages className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(message.id)}
                  title="حذف پیام"
                  aria-label="حذف پیام کاربر"
                  className="rounded p-1 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  }

  // Assistant Message
  const metaParts: string[] = [];
  if (message.model) metaParts.push(message.model);
  if (message.durationMs && !message.isStreaming) metaParts.push(formatDuration(message.durationMs));
  if (message.usage?.totalTokens) {
    metaParts.push(`${message.usage.totalTokens.toLocaleString('fa-IR')} توکن`);
  }

  return (
    <article
      id={`msg-${message.id}`}
      className={`group flex flex-col gap-1.5 rounded-2xl transition-colors duration-500 ${
        highlighted ? 'bg-teal-100/60 p-3 -m-3 dark:bg-teal-900/30' : ''
      }`}
      aria-label="پاسخ دستیار"
    >
      <div className="min-w-0 max-w-full">
        {/* Quiet unboxed sender header */}
        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-800 dark:text-slate-200">هم‌کلام</span>
          {metaParts.map((part, idx) => (
            <span key={idx} className="inline-flex items-center gap-2 tabular-nums">
              <span aria-hidden="true">·</span>
              <span dir={part === message.model ? 'ltr' : 'rtl'}>{part}</span>
            </span>
          ))}
        </div>

        {/* Collapsible reasoning block */}
        {message.reasoning && message.reasoning.trim() && (
          <div className="my-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70">
            <button
              type="button"
              onClick={() => setShowReasoning((prev) => !prev)}
              aria-expanded={showReasoning}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
            >
              <span>روند استدلال مدل</span>
              {showReasoning ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
            </button>
            {showReasoning && (
              <div className="border-t border-slate-200 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 whitespace-pre-wrap dark:border-slate-800 dark:text-slate-400">
                {message.reasoning}
              </div>
            )}
          </div>
        )}

        {/* Error state */}
        {message.error ? (
          <div
            role="alert"
            className="mt-1 flex flex-col gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <p className="leading-relaxed">{message.error}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50"
              >
                بررسی تنظیمات API
              </button>
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100/70 dark:text-red-300 dark:hover:bg-red-950/50"
              >
                تلاش دوباره
              </button>
            </div>
          </div>
        ) : message.content ? (
          <MarkdownRenderer content={message.content} />
        ) : message.isStreaming ? (
          <div className="py-2 text-sm text-slate-500 dark:text-slate-400">
            در حال دریافت پاسخ…
          </div>
        ) : null}

        {/* Streaming cursor indicator */}
        {message.isStreaming && message.content && (
          <span
            aria-hidden="true"
            className="inline-block h-4 w-1.5 translate-y-0.5 rounded-sm bg-teal-600 dark:bg-teal-400 animate-pulse mr-1"
          />
        )}

        {/* Action row */}
        {!message.isStreaming && (
          <div className="mt-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            {message.content && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    <span>کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>کپی</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onRegenerate(message.id)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
                isLastAssistant ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>تولید دوباره</span>
            </button>
            {message.content && (
              <button
                type="button"
                onClick={() => onTranslateMessage(message.content)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 opacity-0 transition-opacity hover:bg-slate-200/70 hover:text-slate-900 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Languages className="h-3.5 w-3.5" />
                <span>ترجمه</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              aria-label="حذف پاسخ"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-red-950/50 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>حذف</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
