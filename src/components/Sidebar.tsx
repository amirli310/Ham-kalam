import { useMemo, useState, type RefObject } from 'react';
import {
  Check,
  Download,
  Languages,
  MessageSquarePlus,
  Pencil,
  Pin,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatSession, ProviderProfile } from '../types';
import { formatRelativeGroup, sortSessions } from '../utils/chatHelpers';
import {
  searchSessionsAndMessages,
  splitHighlightSegments,
  type SearchScope,
} from '../utils/searchHelpers';

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <mark
            key={idx}
            className="rounded-sm bg-teal-200/75 px-0.5 text-slate-900 dark:bg-teal-700/60 dark:text-teal-50"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </>
  );
}

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onSelectMessageMatch: (sessionId: string, messageId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  onRenameSession: (id: string, newTitle: string) => void;
  onTogglePin: (id: string) => void;
  onExportSession: (session: ChatSession) => void;
  profiles: ProviderProfile[];
  activeProfile: ProviderProfile;
  onSwitchProfile: (id: string) => void;
  onOpenSettings: (tab?: 'connection' | 'model' | 'backup') => void;
  onOpenTools: () => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

export function Sidebar({
  open,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onSelectMessageMatch,
  onNewChat,
  onDeleteSession,
  onRenameSession,
  onTogglePin,
  onExportSession,
  profiles,
  activeProfile,
  onSwitchProfile,
  onOpenSettings,
  onOpenTools,
  searchInputRef,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;

  const { searchResults, totalMatches, grouped } = useMemo(() => {
    const sorted = sortSessions(sessions);
    if (isSearching) {
      const { results, totalMatches: count } = searchSessionsAndMessages(sorted, trimmedQuery, scope);
      return { searchResults: results, totalMatches: count, grouped: [] };
    }

    const groups = new Map<string, ChatSession[]>();
    for (const s of sorted) {
      const label = s.pinned ? 'سنجاق‌شده' : formatRelativeGroup(s.updatedAt);
      const bucket = groups.get(label) || [];
      bucket.push(s);
      groups.set(label, bucket);
    }
    return { searchResults: [], totalMatches: 0, grouped: Array.from(groups.entries()) };
  }, [sessions, trimmedQuery, isSearching, scope]);

  const commitRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) onRenameSession(id, trimmed);
    setEditingId(null);
    setEditingTitle('');
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <button
          type="button"
          aria-label="بستن فهرست گفت‌وگوها"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-slate-950/40 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        aria-label="مدیریت گفت‌وگوها"
        className={`fixed inset-y-0 right-0 z-40 flex w-[284px] flex-col border-l border-slate-200 bg-[#F1F5F9] transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-[#0F172A] lg:static lg:z-auto lg:translate-x-0 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Top Brand + New Chat + Search */}
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              هم‌کلام
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن نوار کناری"
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 dark:bg-teal-600 dark:hover:bg-teal-500 dark:focus-visible:ring-offset-slate-900 whitespace-nowrap"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>گفت‌وگوی جدید</span>
          </button>

          {/* Enhanced Message & Conversation Search Bar */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    setQuery('');
                  }
                }}
                placeholder="جست‌وجو در پیام‌ها و گفت‌وگوها..."
                aria-label="جست‌وجو در پیام‌ها و گفت‌وگوها"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-9 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef?.current?.focus();
                  }}
                  aria-label="پاک کردن جست‌وجو"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {isSearching && (
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-md bg-slate-200/70 p-0.5 text-[11px] dark:bg-slate-800">
                  {(
                    [
                      { id: 'all', label: 'همه' },
                      { id: 'titles', label: 'عناوین' },
                      { id: 'messages', label: 'پیام‌ها' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScope(item.id)}
                      className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                        scope === item.id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {totalMatches.toLocaleString('fa-IR')} نتیجه
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Search Results or Grouped Conversations */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {isSearching ? (
            searchResults.length === 0 ? (
              <div className="px-2 py-8 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                موردی برای «{trimmedQuery}» در {scope === 'titles' ? 'عناوین' : scope === 'messages' ? 'پیام‌ها' : 'گفت‌وگوها'} پیدا نشد.
              </div>
            ) : (
              <nav className="space-y-2.5" aria-label="نتایج جست‌وجو">
                {searchResults.map(({ session, messageMatches }) => {
                  const isActive = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      className={`rounded-lg border p-1.5 transition-colors ${
                        isActive
                          ? 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800/90'
                          : 'border-slate-200/70 bg-white/60 dark:border-slate-800 dark:bg-slate-900/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          onClose();
                        }}
                        className="w-full rounded px-2 py-1.5 text-start text-xs font-semibold text-slate-900 hover:bg-slate-100/80 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="block truncate">
                          <HighlightedText text={session.title} query={trimmedQuery} />
                        </span>
                      </button>

                      {messageMatches.length > 0 && (
                        <ul className="mt-1 space-y-1 border-t border-slate-100 pt-1 dark:border-slate-700/70">
                          {messageMatches.map((match) => (
                            <li key={match.messageId}>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectMessageMatch(match.sessionId, match.messageId);
                                  onClose();
                                }}
                                className="w-full rounded-md px-2 py-1.5 text-start text-[11px] leading-relaxed text-slate-600 transition-colors hover:bg-teal-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white"
                              >
                                <span className="ml-1 font-medium text-teal-700 dark:text-teal-400">
                                  {match.role === 'user' ? 'شما:' : 'هم‌کلام:'}
                                </span>
                                <HighlightedText text={match.snippet} query={trimmedQuery} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </nav>
            )
          ) : grouped.length === 0 ? (
            <div className="px-2 py-8 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              هنوز گفت‌وگویی ذخیره نشده است. با نوشتن اولین پیام شروع کنید.
            </div>
          ) : (
            <nav className="space-y-4" aria-label="تاریخچه گفت‌وگوها">
              {grouped.map(([groupLabel, items]) => (
                <div key={groupLabel}>
                  <div className="mb-1.5 px-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {groupLabel}
                  </div>
                  <ul className="space-y-0.5">
                    {items.map((session) => {
                      const isActive = session.id === activeSessionId;
                      const isEditing = editingId === session.id;
                      return (
                        <li
                          key={session.id}
                          className={`group relative flex items-center rounded-lg transition-colors ${
                            isActive
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                              : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          {isEditing ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                commitRename(session.id);
                              }}
                              className="flex w-full items-center gap-1 p-1.5"
                            >
                              <input
                                autoFocus
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingId(null);
                                  }
                                }}
                                aria-label="عنوان جدید گفت‌وگو"
                                className="min-w-0 flex-1 rounded border border-teal-600 bg-white px-2 py-1 text-xs text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="submit"
                                aria-label="ذخیره نام جدید"
                                className="rounded p-1 text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-slate-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectSession(session.id);
                                  onClose();
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2.5 text-start text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-lg"
                              >
                                {session.pinned && (
                                  <Pin className="h-3 w-3 shrink-0 text-teal-700 dark:text-teal-400" />
                                )}
                                <span className="truncate">{session.title}</span>
                              </button>

                              <div
                                className={`absolute left-1 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-md px-1 py-0.5 group-hover:flex group-focus-within:flex ${
                                  isActive
                                    ? 'bg-white shadow-xs dark:bg-slate-800'
                                    : 'bg-[#E2E8F0] dark:bg-slate-800'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => onTogglePin(session.id)}
                                  title={session.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن'}
                                  aria-label={session.pinned ? `برداشتن سنجاق ${session.title}` : `سنجاق کردن ${session.title}`}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                                >
                                  <Pin className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(session.id);
                                    setEditingTitle(session.title);
                                  }}
                                  title="تغییر نام"
                                  aria-label={`تغییر نام ${session.title}`}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onExportSession(session)}
                                  title="خروجی Markdown"
                                  aria-label={`خروجی Markdown برای ${session.title}`}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteSession(session.id)}
                                  title="حذف گفت‌وگو"
                                  aria-label={`حذف ${session.title}`}
                                  className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          )}
        </div>

        {/* Bottom Tools + Active Provider Selector + Settings */}
        <div className="border-t border-slate-200/80 p-3.5 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => {
              onOpenTools();
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-start text-xs font-medium text-slate-800 transition-colors hover:border-teal-500/60 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Languages className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>ترجمه، واژه‌نامه و ابزارها</span>
          </button>

          {profiles.length > 1 && (
            <div>
              <label
                htmlFor="sidebar-profile-select"
                className="mb-1 block text-xs text-slate-500 dark:text-slate-400"
              >
                پروفایل اتصال فعال
              </label>
              <select
                id="sidebar-profile-select"
                value={activeProfile.id}
                onChange={(e) => onSwitchProfile(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenSettings('connection');
              onClose();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-start text-sm text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Settings className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  تنظیمات اتصال و API
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {activeProfile.apiKey.trim()
                    ? `${activeProfile.defaultModel || 'مدل نامشخص'} · کلید ثبت شده`
                    : 'کلید API تنظیم نشده'}
                </div>
              </div>
            </div>
          </button>
        </div>
      </aside>
    </>
  );
}
