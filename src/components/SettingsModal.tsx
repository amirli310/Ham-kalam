import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ApiFormat, ChatSettings, ProviderProfile } from '../types';
import { PERSONA_PRESETS, PROVIDER_PRESETS } from '../data/presets';
import { fetchProviderModels, getActiveTransportMode } from '../services/apiClient';
import { createId, formatDuration } from '../utils/chatHelpers';
import { validateBaseUrl } from '../utils/urlValidation';

export type SettingsTab = 'connection' | 'model' | 'backup';

interface SettingsModalProps {
  open: boolean;
  initialTab: SettingsTab;
  onClose: () => void;
  profiles: ProviderProfile[];
  activeProfileId: string;
  onSaveProfiles: (profiles: ProviderProfile[], nextActiveId: string) => void;
  settings: ChatSettings;
  onChangeSettings: (next: ChatSettings) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
  onClearAllChats: () => void;
  sessionCount: number;
}

export function SettingsModal({
  open,
  initialTab,
  onClose,
  profiles,
  activeProfileId,
  onSaveProfiles,
  settings,
  onChangeSettings,
  onExportBackup,
  onImportBackup,
  onClearAllChats,
  sessionCount,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draftProfiles, setDraftProfiles] = useState<ProviderProfile[]>(profiles);
  const [editingId, setEditingId] = useState<string>(activeProfileId);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDraftProfiles(profiles);
      setEditingId(activeProfileId || profiles[0]?.id || '');
      setTestResult(null);
      setConfirmClear(false);
      setBackupFeedback(null);
    }
  }, [open, initialTab, profiles, activeProfileId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const current = draftProfiles.find((p) => p.id === editingId) || draftProfiles[0];
  const isDirectMode = getActiveTransportMode() === 'direct';
  const urlValidation = validateBaseUrl(current?.baseUrl || '', { allowLocal: isDirectMode });

  const updateCurrent = (patch: Partial<ProviderProfile>) => {
    if (!current) return;
    setDraftProfiles((prev) => prev.map((p) => (p.id === current.id ? { ...p, ...patch } : p)));
    if (patch.baseUrl !== undefined || patch.apiKey !== undefined || patch.apiFormat !== undefined) {
      setTestResult(null);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset || !current) return;
    updateCurrent({
      name: preset.id === 'custom' ? current.name : preset.name,
      apiFormat: preset.apiFormat,
      baseUrl: preset.baseUrl,
      availableModels: [...preset.suggestedModels],
      defaultModel: preset.suggestedModels[0] || current.defaultModel,
    });
  };

  const handleAddProfile = () => {
    const newProfile: ProviderProfile = {
      id: createId('prof'),
      name: `پروفایل ${draftProfiles.length + 1}`,
      apiFormat: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      defaultModel: 'gpt-4o-mini',
      availableModels: ['gpt-4o-mini', 'gpt-4o'],
      customHeaders: [],
      rememberKey: true,
    };
    setDraftProfiles((prev) => [...prev, newProfile]);
    setEditingId(newProfile.id);
    setTestResult(null);
  };

  const handleDeleteProfile = (id: string) => {
    if (draftProfiles.length <= 1) return;
    const next = draftProfiles.filter((p) => p.id !== id);
    setDraftProfiles(next);
    if (editingId === id) setEditingId(next[0].id);
  };

  const handleTestAndFetchModels = async () => {
    if (!current) return;
    const check = validateBaseUrl(current.baseUrl, { allowLocal: isDirectMode });
    if (!check.valid) {
      setTestResult({ ok: false, message: check.error || 'آدرس Base URL نامعتبر است.' });
      return;
    }

    setTesting(true);
    setTestResult(null);
    try {
      const result = await fetchProviderModels({
        baseUrl: check.normalizedUrl,
        apiKey: current.apiKey,
        apiFormat: current.apiFormat,
        customHeaders: current.customHeaders,
      });

      const mergedModels = result.models.length > 0 ? result.models : current.availableModels;
      const nextDefault =
        current.defaultModel && (mergedModels.length === 0 || mergedModels.includes(current.defaultModel))
          ? current.defaultModel
          : mergedModels[0] || current.defaultModel;

      updateCurrent({
        baseUrl: check.normalizedUrl,
        availableModels: mergedModels,
        defaultModel: nextDefault,
        lastTestedAt: new Date().toISOString(),
        lastTestLatencyMs: result.latencyMs,
      });

      setTestResult({
        ok: true,
        message:
          result.models.length > 0
            ? `اتصال موفق بود (${formatDuration(result.latencyMs)}). ${result.models.length.toLocaleString('fa-IR')} مدل دریافت شد.`
            : `اتصال برقرار شد (${formatDuration(result.latencyMs)})، اما فهرست مدلی برگردانده نشد. می‌توانید نام مدل را دستی وارد کنید.`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرور.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleAddHeader = () => {
    if (!current) return;
    updateCurrent({
      customHeaders: [...current.customHeaders, { id: createId('hdr'), key: '', value: '' }],
    });
  };

  const handleUpdateHeader = (id: string, key: string, value: string) => {
    if (!current) return;
    updateCurrent({
      customHeaders: current.customHeaders.map((h) => (h.id === id ? { ...h, key, value } : h)),
    });
  };

  const handleRemoveHeader = (id: string) => {
    if (!current) return;
    updateCurrent({
      customHeaders: current.customHeaders.filter((h) => h.id !== id),
    });
  };

  const handleSave = () => {
    const cleaned = draftProfiles.map((p) => {
      const check = validateBaseUrl(p.baseUrl, { allowLocal: isDirectMode });
      return {
        ...p,
        name: p.name.trim() || 'پروفایل بدون نام',
        baseUrl: check.valid ? check.normalizedUrl : p.baseUrl.trim(),
        apiKey: p.apiKey.trim(),
        defaultModel: p.defaultModel.trim() || p.availableModels[0] || 'gpt-4o-mini',
      };
    });
    onSaveProfiles(cleaned, current?.id || cleaned[0].id);
    onClose();
  };

  const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await onImportBackup(file);
      setBackupFeedback({ ok: true, message: 'فایل پشتیبان با موفقیت وارد شد.' });
    } catch (err) {
      setBackupFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'خطا در خواندن فایل پشتیبان.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0F172A]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 id="settings-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
            تنظیمات هم‌کلام
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن تنظیمات"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          {(
            [
              { id: 'connection', label: 'اتصال و کلید API' },
              { id: 'model', label: 'پرامپت سیستم و پارامترها' },
              { id: 'backup', label: 'پشتیبان‌گیری' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'connection' && current && (
            <div className="space-y-5">
              {/* Saved Profiles Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    پروفایل‌های اتصال
                  </span>
                  <button
                    type="button"
                    onClick={handleAddProfile}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    افزودن پروفایل
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftProfiles.map((p) => (
                    <div
                      key={p.id}
                      className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                        p.id === current.id
                          ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(p.id);
                          setTestResult(null);
                        }}
                        className="px-3 py-1.5 font-medium"
                      >
                        {p.name}
                      </button>
                      {draftProfiles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteProfile(p.id)}
                          aria-label={`حذف پروفایل ${p.name}`}
                          className="pl-2 pr-0.5 py-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <div className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  پرکردن سریع از سرویس‌های رایج
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.id)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 transition-colors hover:border-teal-500 hover:bg-teal-50 hover:text-teal-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-teal-500 dark:hover:bg-teal-950/30 dark:hover:text-teal-200"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Profile Name + API Format */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    نام پروفایل
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={current.name}
                    onChange={(e) => updateCurrent({ name: e.target.value })}
                    placeholder="مثلاً: سرویس اصلی"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="api-format"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    فرمت پروتکل API
                  </label>
                  <select
                    id="api-format"
                    dir="ltr"
                    value={current.apiFormat}
                    onChange={(e) => updateCurrent({ apiFormat: e.target.value as ApiFormat })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="openai">OpenAI Compatible (/chat/completions)</option>
                    <option value="anthropic">Anthropic Messages (/messages)</option>
                    <option value="gemini">Google Gemini (:generateContent)</option>
                  </select>
                </div>
              </div>

              {/* Base URL */}
              <div>
                <label
                  htmlFor="base-url-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  آدرس Base URL
                </label>
                <input
                  id="base-url-input"
                  type="url"
                  dir="ltr"
                  value={current.baseUrl}
                  onChange={(e) => updateCurrent({ baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 dark:bg-slate-900 dark:text-slate-100 ${
                    current.baseUrl.trim() && !urlValidation.valid
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-600'
                      : 'border-slate-300 focus:border-teal-600 focus:ring-teal-600/20 dark:border-slate-700'
                  }`}
                />
                {current.baseUrl.trim() && !urlValidation.valid ? (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                    {urlValidation.error}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    نشانی پایه سرویس عمومی را وارد کنید؛ مسیرهایی مانند <code dir="ltr">/chat/completions</code> به‌صورت خودکار افزوده می‌شوند.
                  </p>
                )}
              </div>

              {/* API Key */}
              <div>
                <label
                  htmlFor="api-key-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  کلید API
                </label>
                <div className="relative">
                  <input
                    id="api-key-input"
                    type={showKey ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="off"
                    value={current.apiKey}
                    onChange={(e) => updateCurrent({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? 'مخفی کردن کلید' : 'نمایش کلید'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={current.rememberKey}
                    onChange={(e) => updateCurrent({ rememberKey: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <span>ذخیره کلید در مرورگر همین دستگاه (در غیر این صورت فقط تا زمان باز بودن تب نگه داشته می‌شود)</span>
                </label>
              </div>

              {/* Test & Fetch Models */}
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    انتخاب یا دریافت خودکار مدل
                  </span>
                  <button
                    type="button"
                    onClick={handleTestAndFetchModels}
                    disabled={testing || !urlValidation.valid}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    {testing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>آزمایش اتصال و دریافت مدل‌ها</span>
                  </button>
                </div>

                {testResult && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs leading-relaxed ${
                      testResult.ok
                        ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                        : 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="default-model-input"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      نام مدل فعال (ورود دستی)
                    </label>
                    <input
                      id="default-model-input"
                      type="text"
                      dir="ltr"
                      value={current.defaultModel}
                      onChange={(e) => updateCurrent({ defaultModel: e.target.value })}
                      placeholder="gpt-4o-mini"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="fetched-model-select"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      انتخاب از لیست مدل‌های موجود
                    </label>
                    <select
                      id="fetched-model-select"
                      dir="ltr"
                      value={current.availableModels.includes(current.defaultModel) ? current.defaultModel : ''}
                      onChange={(e) => {
                        if (e.target.value) updateCurrent({ defaultModel: e.target.value });
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">-- انتخاب مدل --</option>
                      {current.availableModels.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Optional Custom Headers */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    هدرهای سفارشی (اختیاری)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddHeader}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    افزودن هدر
                  </button>
                </div>
                {current.customHeaders.map((h) => (
                  <div key={h.id} className="flex items-center gap-2" dir="ltr">
                    <input
                      type="text"
                      value={h.key}
                      onChange={(e) => handleUpdateHeader(h.id, e.target.value, h.value)}
                      placeholder="Header-Name"
                      className="w-2/5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={h.value}
                      onChange={(e) => handleUpdateHeader(h.id, h.key, e.target.value)}
                      placeholder="Value"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveHeader(h.id)}
                      aria-label="حذف هدر"
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'model' && (
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  شخصیت و دستورالعمل سیستم (System Prompt)
                </div>
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {PERSONA_PRESETS.map((persona) => (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          personaId: persona.id,
                          systemPrompt: persona.systemPrompt,
                        })
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        settings.personaId === persona.id
                          ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {persona.name}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      personaId: 'custom',
                      systemPrompt: e.target.value,
                    })
                  }
                  aria-label="متن پرامپت سیستم"
                  placeholder="رفتار و نقش دلخواه دستیار را بنویسید..."
                  className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <label htmlFor="temp-range" className="font-medium text-slate-700 dark:text-slate-300">
                      خلاقیت پاسخ (Temperature)
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {settings.temperature.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id="temp-range"
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={settings.temperature}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, temperature: Number(e.target.value) })
                    }
                    className="w-full accent-teal-700"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                    <span>دقیق (۰)</span>
                    <span>متعادل</span>
                    <span>خلاق (۲)</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <label htmlFor="topp-range" className="font-medium text-slate-700 dark:text-slate-300">
                      تنوع واژگان (Top P)
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {settings.topP.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="topp-range"
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={settings.topP}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, topP: Number(e.target.value) })
                    }
                    className="w-full accent-teal-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="max-tokens-input"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    حداکثر توکن خروجی
                  </label>
                  <input
                    id="max-tokens-input"
                    type="number"
                    min={64}
                    max={65536}
                    step={128}
                    value={settings.maxTokens}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        maxTokens: Math.max(64, Math.min(65536, Number(e.target.value) || 2048)),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="context-limit-input"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    تعداد پیام‌های ارسالی در حافظه گفت‌وگو
                  </label>
                  <input
                    id="context-limit-input"
                    type="number"
                    min={2}
                    max={100}
                    value={settings.contextLimit}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        contextLimit: Math.max(2, Math.min(100, Number(e.target.value) || 20)),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    پخش جریانی پاسخ (Streaming)
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    نمایش کلمه‌به‌کلمه پاسخ بلافاصله هنگام تولید
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.stream}
                  onChange={(e) => onChangeSettings({ ...settings, stream: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                />
              </label>
            </div>
          )}

          {tab === 'backup' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                گفت‌وگوها و تنظیمات شما به‌صورت محلی در مرورگر همین دستگاه ذخیره می‌شوند. هنگام خروجی گرفتن از فایل پشتیبان، کلیدهای API برای امنیت بیشتر حذف می‌شوند.
              </p>

              {backupFeedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs ${
                    backupFeedback.ok
                      ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                  }`}
                >
                  {backupFeedback.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{backupFeedback.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-4 w-4" />
                  <span>دانلود پشتیبان JSON</span>
                </button>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4" />
                  <span>بازیابی از فایل JSON</span>
                  <input type="file" accept=".json,application/json" className="hidden" onChange={handleBackupFile} />
                </label>
              </div>

              <div className="mt-4 rounded-xl border border-red-200/80 bg-red-50/50 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-red-900 dark:text-red-200">
                      پاک‌سازی همه گفت‌وگوها
                    </div>
                    <div className="text-xs text-red-700/80 dark:text-red-300/80 tabular-nums">
                      {sessionCount.toLocaleString('fa-IR')} گفت‌وگوی ذخیره‌شده حذف می‌شود.
                    </div>
                  </div>
                  {confirmClear ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        انصراف
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllChats();
                          setConfirmClear(false);
                          setBackupFeedback({ ok: true, message: 'تمام گفت‌وگوها پاک شدند.' });
                        }}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                      >
                        تأیید حذف
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={sessionCount === 0}
                      onClick={() => setConfirmClear(true)}
                      className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                    >
                      حذف همه
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            بستن
          </button>
          {tab === 'connection' && (
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              ذخیره اتصال
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
