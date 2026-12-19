import React, { useEffect, useRef } from 'react';
import { ArrowUp, FileText, Paperclip, Square, X } from 'lucide-react';
import type { MessageAttachment, PersonaPreset } from '../types';
import { formatFileSize } from '../utils/chatHelpers';

interface ChatComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  attachments: MessageAttachment[];
  onAddFiles: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  personaId: string;
  personas: PersonaPreset[];
  onSelectPersona: (id: string) => void;
  hasApiKey: boolean;
  showApiBanner: boolean;
  activeModel: string;
  availableModels: string[];
  onChangeModel: (model: string) => void;
  onOpenSettings: () => void;
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  personaId,
  personas,
  onSelectPersona,
  hasApiKey,
  showApiBanner,
  activeModel,
  availableModels,
  onChangeModel,
  onOpenSettings,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div className="border-t border-slate-200/80 bg-[#F8FAFC]/95 px-4 py-3 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#0B1120]/95">
      <div className="mx-auto max-w-3xl">
        {!hasApiKey && showApiBanner && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <span>برای دریافت پاسخ، ابتدا Base URL و کلید API خود را ثبت کنید.</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-semibold underline decoration-amber-600/50 underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100 whitespace-nowrap shrink-0"
            >
              تنظیم اتصال
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-300/90 bg-white shadow-xs transition-colors focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/15 dark:border-slate-700/90 dark:bg-slate-900 dark:focus-within:border-teal-500">
          {/* Attachment previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {att.kind === 'image' && att.dataUrl ? (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded object-cover"
                    />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                  )}
                  <div className="min-w-0">
                    <div className="max-w-[140px] truncate" dir="ltr">
                      {att.name}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {formatFileSize(att.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`حذف پیوست ${att.name}`}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="پیام خود را بنویسید..."
            aria-label="متن پیام"
            className="block max-h-[200px] min-h-[48px] w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />

          {/* Bottom toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.txt,.md,.json,.csv,.js,.ts,.tsx,.jsx,.py,.html,.css,.xml,.yaml,.yml,.sql,.log"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onAddFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="پیوست تصویر یا فایل متنی"
                aria-label="پیوست فایل یا تصویر"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 shrink-0"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <select
                value={personaId}
                onChange={(e) => onSelectPersona(e.target.value)}
                aria-label="حالت دستیار"
                className="h-8 max-w-[140px] rounded-lg border border-transparent bg-slate-100 px-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 focus:border-teal-600 focus:outline-none dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value="custom">سفارشی</option>
              </select>

              {availableModels.length > 0 ? (
                <select
                  dir="ltr"
                  value={activeModel}
                  onChange={(e) => onChangeModel(e.target.value)}
                  aria-label="انتخاب مدل"
                  className="hidden sm:block h-8 max-w-[190px] truncate rounded-lg border border-transparent bg-slate-100 px-2 font-mono text-[11px] text-slate-700 transition-colors hover:bg-slate-200/70 focus:border-teal-600 focus:outline-none dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {!availableModels.includes(activeModel) && activeModel && (
                    <option value={activeModel}>{activeModel}</option>
                  )}
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="توقف تولید پاسخ"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>توقف</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  aria-label="ارسال پیام"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 dark:bg-teal-600 dark:hover:bg-teal-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 whitespace-nowrap"
                >
                  <span>ارسال</span>
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
