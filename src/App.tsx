import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Languages,
  Menu,
  Moon,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatSession,
  ChatSettings,
  MessageAttachment,
  ProviderProfile,
} from './types';
import { PERSONA_PRESETS, STARTER_PROMPTS } from './data/presets';
import { streamChatCompletion } from './services/apiClient';
import {
  createId,
  exportSessionToMarkdown,
  generateChatTitle,
  sanitizeProfilesForBackup,
  selectContextMessages,
  validateImportedSessions,
} from './utils/chatHelpers';
import { splitThinkTags } from './utils/sseParser';
import type { ToolId } from './utils/toolPrompts';
import {
  loadActiveProfileId,
  loadActiveSessionId,
  loadProfiles,
  loadSessions,
  loadSettings,
  saveActiveProfileId,
  saveActiveSessionId,
  saveProfiles,
  saveSessions,
  saveSettings,
} from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { MessageItem } from './components/MessageItem';
import { ChatComposer } from './components/ChatComposer';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { ToolsPanel } from './components/ToolsPanel';

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [profiles, setProfiles] = useState<ProviderProfile[]>(() => loadProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadActiveProfileId(loadProfiles())
  );
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => loadActiveSessionId());
  const [settings, setSettings] = useState<ChatSettings>(() => loadSettings());

  const [inputValue, setInputValue] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('connection');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsInitialTool, setToolsInitialTool] = useState<ToolId>('translate');
  const [toolsInitialInput, setToolsInitialInput] = useState('');
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  // Sync Tailwind dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveActiveProfileId(activeProfileId);
  }, [activeProfileId]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Scroll to bottom smoothly when new messages arrive
  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [activeSession?.messages, isStreaming]);

  // Global Ctrl+K / Cmd+K shortcut to focus sidebar search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 60);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectMessageMatch = useCallback((sessionId: string, messageId: string) => {
    shouldAutoScrollRef.current = false;
    setActiveSessionId(sessionId);
    setHighlightedMessageId(messageId);
    setTimeout(() => {
      const target = document.getElementById(`msg-${messageId}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    setTimeout(() => {
      setHighlightedMessageId((prev) => (prev === messageId ? null : prev));
    }, 2600);
  }, []);

  const openTools = useCallback((toolId: ToolId = 'translate', prefill = '') => {
    setToolsInitialTool(toolId);
    setToolsInitialInput(prefill);
    setToolsOpen(true);
  }, []);

  const handleSendToolToChat = useCallback(
    (title: string, userPrompt: string, assistantOutput: string) => {
      const now = new Date().toISOString();
      const newSession: ChatSession = {
        id: createId('chat'),
        title,
        createdAt: now,
        updatedAt: now,
        personaId: settings.personaId,
        systemPrompt: settings.systemPrompt,
        messages: [
          {
            id: createId('msg'),
            role: 'user',
            content: userPrompt,
            createdAt: now,
          },
          {
            id: createId('msg'),
            role: 'assistant',
            content: assistantOutput,
            createdAt: now,
            model: activeProfile.defaultModel.trim() || 'gpt-4o-mini',
            profileName: activeProfile.name,
          },
        ],
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(newSession.id);
      shouldAutoScrollRef.current = true;
      showToast('نتیجه به عنوان گفت‌وگوی جدید ذخیره شد.');
    },
    [activeProfile.defaultModel, activeProfile.name, settings.personaId, settings.systemPrompt, showToast]
  );

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 120;
  };

  const openSettings = (tab: SettingsTab = 'connection') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setActiveSessionId(null);
    setInputValue('');
    setAttachments([]);
  };

  const handleSaveProfiles = (nextProfiles: ProviderProfile[], nextActiveId: string) => {
    setProfiles(nextProfiles);
    setActiveProfileId(nextActiveId);
    showToast('تنظیمات اتصال ذخیره شد.');
  };

  const handleChangeModel = (model: string) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, defaultModel: model } : p))
    );
  };

  const handleSelectPersona = (personaId: string) => {
    const preset = PERSONA_PRESETS.find((p) => p.id === personaId);
    if (preset) {
      setSettings((prev) => ({
        ...prev,
        personaId: preset.id,
        systemPrompt: preset.systemPrompt,
      }));
      if (activeSession) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? { ...s, personaId: preset.id, systemPrompt: preset.systemPrompt }
              : s
          )
        );
      }
    } else {
      setSettings((prev) => ({ ...prev, personaId: 'custom' }));
    }
  };

  const handleAddFiles = async (files: FileList) => {
    const next: MessageAttachment[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      if (file.size > 4 * 1024 * 1024) {
        showToast(`حجم فایل ${file.name} بیش از ۴ مگابایت است.`);
        continue;
      }
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read error'));
          reader.readAsDataURL(file);
        }).catch(() => '');
        if (dataUrl) {
          next.push({
            id: createId('att'),
            name: file.name,
            mimeType: file.type,
            kind: 'image',
            dataUrl,
            size: file.size,
          });
        }
      } else {
        const textContent = await file.text().catch(() => '');
        next.push({
          id: createId('att'),
          name: file.name,
          mimeType: file.type || 'text/plain',
          kind: 'text',
          textContent,
          size: file.size,
        });
      }
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 6));
    }
  };

  const runAssistantTurn = useCallback(
    async (sessionId: string, historyForRequest: ChatMessage[], systemPrompt: string) => {
      const assistantMsgId = createId('msg');
      const modelToUse = activeProfile.defaultModel.trim() || 'gpt-4o-mini';
      const startedAt = Date.now();

      const placeholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        model: modelToUse,
        profileName: activeProfile.name,
        isStreaming: true,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: [...s.messages, placeholder],
              }
            : s
        )
      );

      // Fail clearly if API key isn't configured — never fake a response
      if (!activeProfile.apiKey.trim()) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isStreaming: false,
                          error:
                            'کلید API تنظیم نشده است. لطفاً از بخش «تنظیمات اتصال و API»، آدرس Base URL و کلید خود را وارد کنید.',
                        }
                      : m
                  ),
                }
              : s
          )
        );
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      shouldAutoScrollRef.current = true;

      let rawContent = '';
      let explicitReasoning = '';
      let promptTokens: number | undefined;
      let completionTokens: number | undefined;
      let totalTokens: number | undefined;
      let errorMsg: string | undefined;

      const patchAssistant = (done: boolean) => {
        const split = splitThinkTags(rawContent);
        const combinedReasoning = [explicitReasoning, split.reasoning]
          .filter(Boolean)
          .join('\n')
          .trim();

        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  updatedAt: new Date().toISOString(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: split.content,
                          reasoning: combinedReasoning || undefined,
                          error: errorMsg,
                          isStreaming: !done,
                          durationMs: done ? Date.now() - startedAt : undefined,
                          usage:
                            promptTokens !== undefined ||
                            completionTokens !== undefined ||
                            totalTokens !== undefined
                              ? {
                                  promptTokens,
                                  completionTokens,
                                  totalTokens:
                                    totalTokens ??
                                    (promptTokens !== undefined && completionTokens !== undefined
                                      ? promptTokens + completionTokens
                                      : undefined),
                                }
                              : undefined,
                        }
                      : m
                  ),
                }
              : s
          )
        );
      };

      try {
        const contextMessages = selectContextMessages(historyForRequest, settings.contextLimit);
        await streamChatCompletion({
          profile: activeProfile,
          model: modelToUse,
          messages: contextMessages,
          systemPrompt,
          settings,
          signal: controller.signal,
          onEvent: (ev) => {
            if (ev.type === 'delta') {
              rawContent += ev.text;
              patchAssistant(false);
            } else if (ev.type === 'reasoning') {
              explicitReasoning += ev.text;
              patchAssistant(false);
            } else if (ev.type === 'usage') {
              if (ev.promptTokens !== undefined) promptTokens = ev.promptTokens;
              if (ev.completionTokens !== undefined) completionTokens = ev.completionTokens;
              if (ev.totalTokens !== undefined) totalTokens = ev.totalTokens;
            } else if (ev.type === 'error') {
              errorMsg = ev.message;
              patchAssistant(false);
            }
          },
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          // User stopped generation cleanly; preserve partial output
        } else {
          errorMsg = err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرور.';
        }
      } finally {
        patchAssistant(true);
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [activeProfile, settings]
  );

  const handleSend = async () => {
    const trimmed = inputValue.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;

    const userMessage: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: trimmed,
      attachments: attachments.length > 0 ? attachments : undefined,
      createdAt: new Date().toISOString(),
    };

    setInputValue('');
    setAttachments([]);

    let targetSessionId = activeSession?.id;
    let nextHistory: ChatMessage[];
    let systemPrompt = settings.systemPrompt;

    if (!targetSessionId) {
      targetSessionId = createId('chat');
      const newSession: ChatSession = {
        id: targetSessionId,
        title: generateChatTitle(trimmed || attachments[0]?.name || 'گفت‌وگوی جدید'),
        messages: [userMessage],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        personaId: settings.personaId,
        systemPrompt: settings.systemPrompt,
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(targetSessionId);
      nextHistory = [userMessage];
    } else {
      const existing = sessions.find((s) => s.id === targetSessionId);
      systemPrompt = existing?.systemPrompt ?? settings.systemPrompt;
      nextHistory = [...(existing?.messages || []), userMessage];
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: nextHistory,
              }
            : s
        )
      );
    }

    await runAssistantTurn(targetSessionId, nextHistory, systemPrompt);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleEditUserMessage = async (messageId: string, newContent: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;

    const updatedUserMsg: ChatMessage = {
      ...activeSession.messages[idx],
      content: newContent,
      createdAt: new Date().toISOString(),
    };
    const truncated = [...activeSession.messages.slice(0, idx), updatedUserMsg];

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              updatedAt: new Date().toISOString(),
              messages: truncated,
            }
          : s
      )
    );

    await runAssistantTurn(
      activeSession.id,
      truncated,
      activeSession.systemPrompt ?? settings.systemPrompt
    );
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

    const historyUpToUser = activeSession.messages.slice(0, idx);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, updatedAt: new Date().toISOString(), messages: historyUpToUser }
          : s
      )
    );

    await runAssistantTurn(
      activeSession.id,
      historyUpToUser,
      activeSession.systemPrompt ?? settings.systemPrompt
    );
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, messages: s.messages.filter((m) => m.id !== messageId) }
          : s
      )
    );
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) {
      setActiveSessionId(null);
    }
  };

  const handleRenameSession = (id: string, newTitle: string) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title: newTitle } : s)));
  };

  const handleTogglePin = (id: string) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s)));
  };

  const handleExportSession = (session: ChatSession) => {
    const md = exportSessionToMarkdown(session);
    const safeName = session.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'chat';
    downloadTextFile(`${safeName}.md`, md, 'text/markdown;charset=utf-8');
    showToast('فایل Markdown ذخیره شد.');
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      sessions,
      profiles: sanitizeProfilesForBackup(profiles),
      settings,
    };
    downloadTextFile(
      `hamkalam-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    showToast('فایل پشتیبان دانلود شد.');
  };

  const handleImportBackup = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text) as { sessions?: unknown; settings?: Partial<ChatSettings> };
    const importedSessions = validateImportedSessions(parsed.sessions ?? parsed);
    if (importedSessions.length === 0) {
      throw new Error('هیچ گفت‌وگوی معتبری در این فایل یافت نشد.');
    }
    setSessions((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const fresh = importedSessions.filter((s) => !existingIds.has(s.id));
      return [...fresh, ...prev];
    });
    if (parsed.settings && typeof parsed.settings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...parsed.settings,
        theme: prev.theme,
      }));
    }
    showToast(`${importedSessions.length.toLocaleString('fa-IR')} گفت‌وگو بازیابی شد.`);
  };

  const handleClearAllChats = () => {
    setSessions([]);
    setActiveSessionId(null);
  };

  const activeMessages = activeSession?.messages || [];
  const lastAssistantId = [...activeMessages].reverse().find((m) => m.role === 'assistant')?.id;
  const activePersonaId = activeSession?.personaId || settings.personaId;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          shouldAutoScrollRef.current = true;
        }}
        onSelectMessageMatch={handleSelectMessageMatch}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        onTogglePin={handleTogglePin}
        onExportSession={handleExportSession}
        profiles={profiles}
        activeProfile={activeProfile}
        onSwitchProfile={(id) => setActiveProfileId(id)}
        onOpenSettings={openSettings}
        onOpenTools={() => openTools('translate', '')}
        searchInputRef={searchInputRef}
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#0B1120]/85">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="باز کردن فهرست گفت‌وگوها"
              className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0 truncate">
              <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                {activeSession ? activeSession.title : 'گفت‌وگوی جدید'}
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                <span className="truncate">{activeProfile.name}</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono truncate">
                  {activeProfile.defaultModel || 'مدل نامشخص'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openTools('translate', '')}
              title="ترجمه، واژه‌نامه و ابزارهای سریع"
              aria-label="ترجمه و ابزارهای سریع"
              className="inline-flex items-center gap-1.5 rounded-lg p-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              <Languages className="h-4 w-4" />
              <span className="hidden md:inline">ترجمه و ابزارها</span>
            </button>
            <button
              type="button"
              onClick={() => openSettings('model')}
              title="پارامترها و پرامپت سیستم"
              aria-label="پارامترها و پرامپت سیستم"
              className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              title={settings.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              aria-label={settings.theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
              className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openSettings('connection')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">اتصال API</span>
            </button>
          </div>
        </header>

        {/* Conversation Viewport */}
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto"
        >
          {activeMessages.length === 0 ? (
            <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-10">
              <div className="mb-8 text-center">
                <h2 className="text-balance text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
                  چطور می‌توانم کمکتان کنم؟
                </h2>
                <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  هم‌کلام به هر سرویس سازگار با OpenAI، Anthropic یا Gemini با Base URL و کلید API شخصی شما متصل می‌شود. کلیدها روی دستگاه خودتان باقی می‌مانند.
                </p>

                {!activeProfile.apiKey.trim() && (
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => openSettings('connection')}
                      className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <span>تنظیم Base URL و کلید API</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.id}
                    type="button"
                    onClick={() => {
                      handleSelectPersona(starter.personaId);
                      setInputValue(starter.prompt);
                    }}
                    className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-start transition-colors hover:border-teal-500/60 hover:bg-teal-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-teal-500/60 dark:hover:bg-slate-800/80"
                  >
                    <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                      {starter.category}
                    </span>
                    <span className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {starter.title}
                    </span>
                    <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {starter.preview || starter.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
              {activeMessages.map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  isLastAssistant={msg.id === lastAssistantId}
                  highlighted={msg.id === highlightedMessageId}
                  onEditUserMessage={handleEditUserMessage}
                  onRegenerate={handleRegenerate}
                  onDelete={handleDeleteMessage}
                  onTranslateMessage={(text) => openTools('translate', text)}
                  onOpenSettings={() => openSettings('connection')}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </main>

        {/* Composer */}
        <ChatComposer
          value={inputValue}
          onChange={setInputValue}
          onSend={handleSend}
          onStop={handleStop}
          isStreaming={isStreaming}
          attachments={attachments}
          onAddFiles={handleAddFiles}
          onRemoveAttachment={(id) =>
            setAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          personaId={activePersonaId}
          personas={PERSONA_PRESETS}
          onSelectPersona={handleSelectPersona}
          hasApiKey={Boolean(activeProfile.apiKey.trim())}
          showApiBanner={activeMessages.length > 0}
          activeModel={activeProfile.defaultModel}
          availableModels={activeProfile.availableModels}
          onChangeModel={handleChangeModel}
          onOpenSettings={() => openSettings('connection')}
        />
      </div>

      {/* Settings Dialog */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        onSaveProfiles={handleSaveProfiles}
        settings={settings}
        onChangeSettings={setSettings}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onClearAllChats={handleClearAllChats}
        sessionCount={sessions.length}
      />

      {/* Tools Dialog (Translator, Dictionary, Summarizer, Rewriter, Code Helper) */}
      <ToolsPanel
        open={toolsOpen}
        initialTool={toolsInitialTool}
        initialInput={toolsInitialInput}
        onClose={() => setToolsOpen(false)}
        activeProfile={activeProfile}
        settings={settings}
        onOpenSettings={() => openSettings('connection')}
        onSendToChat={handleSendToolToChat}
      />

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
