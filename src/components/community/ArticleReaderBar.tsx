import React, { useState } from 'react';
import { Bookmark, Check, FolderPlus, ListChecks, User } from 'lucide-react';
import type { Article } from '../../types/blog';
import type { ReaderBookmark, ReaderReadingList } from '../../types/community';
import type { ReaderSessionState } from '../../services/reader-auth-service';
import { createReaderList, updateReaderListArticles } from '../../services/reader-library-service';

interface ArticleReaderBarProps {
  article: Article;
  readerSession: ReaderSessionState | null;
  bookmarks: ReaderBookmark[];
  lists: ReaderReadingList[];
  isBookmarkedLocally: boolean;
  onToggleBookmark: () => void | Promise<void>;
  onListsChange: (next: ReaderReadingList[]) => void;
  onNavigate: (url: string) => void;
}

export const ArticleReaderBar: React.FC<ArticleReaderBarProps> = ({
  article,
  readerSession,
  bookmarks,
  lists,
  isBookmarkedLocally,
  onToggleBookmark,
  onListsChange,
  onNavigate
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickListName, setQuickListName] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuError, setMenuError] = useState('');

  const isCloudBookmarked = readerSession
    ? bookmarks.some(b => b.articleId === article.id)
    : isBookmarkedLocally;

  const handleToggleInList = async (list: ReaderReadingList) => {
    if (!readerSession) return;
    setBusy(true);
    setMenuError('');
    try {
      const exists = list.articleIds.includes(article.id);
      const nextIds = exists
        ? list.articleIds.filter(id => id !== article.id)
        : [...list.articleIds, article.id];
      const updated = await updateReaderListArticles(readerSession.user.uid, list.id, nextIds);
      if (updated) {
        onListsChange(lists.map(l => (l.id === list.id ? updated : l)));
      }
    } catch (err: any) {
      setMenuError(err?.message || 'Unable to update reading list.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerSession || quickListName.trim().length < 2) return;
    setBusy(true);
    setMenuError('');
    try {
      const created = await createReaderList(readerSession.user.uid, {
        title: quickListName,
        articleIds: [article.id]
      });
      onListsChange([created, ...lists]);
      setQuickListName('');
    } catch (err: any) {
      setMenuError(err?.message || 'Unable to create reading list.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative my-5 rounded-xl border border-stone-200 bg-[#FAF9F6] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void onToggleBookmark()}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
            isCloudBookmarked
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-800 border-stone-300 hover:border-stone-500'
          }`}
        >
          <Bookmark
            className="w-3.5 h-3.5"
            fill={isCloudBookmarked ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
          <span>
            {isCloudBookmarked
              ? readerSession
                ? 'Saved to Account'
                : 'Bookmarked'
              : readerSession
                ? 'Save to Account'
                : 'Save Article'}
          </span>
        </button>

        {readerSession ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-300 bg-white text-stone-800 hover:border-stone-500 transition-colors"
            >
              <ListChecks className="w-3.5 h-3.5 text-blue-900" aria-hidden="true" />
              <span>Add to Reading List</span>
            </button>

            {menuOpen && (
              <div className="absolute left-0 mt-2 w-72 rounded-xl border border-stone-200 bg-white shadow-lg p-3.5 z-30 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-900">
                  <span>Your Reading Lists</span>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="text-stone-400 hover:text-stone-700"
                  >
                    Close
                  </button>
                </div>

                {menuError && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                    {menuError}
                  </p>
                )}

                {lists.length === 0 ? (
                  <p className="text-[11px] text-stone-500">No reading lists yet. Create one below:</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {lists.map(list => {
                      const inList = list.articleIds.includes(article.id);
                      return (
                        <button
                          key={list.id}
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleInList(list)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 flex items-center justify-between text-xs text-stone-800"
                        >
                          <span className="truncate">{list.title}</span>
                          {inList && <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleQuickCreateList}
                  className="pt-2 border-t border-stone-100 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    minLength={2}
                    maxLength={80}
                    value={quickListName}
                    onChange={e => setQuickListName(e.target.value)}
                    placeholder="New list title…"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={busy || quickListName.trim().length < 2}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold disabled:opacity-50"
                    title="Create reading list"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              </div>
            )}
          </div>
        ) : (
          <a
            href="/account"
            onClick={e => {
              e.preventDefault();
              onNavigate('/account');
            }}
            className="text-xs text-stone-600 hover:text-blue-900 font-medium underline underline-offset-4"
          >
            Sign in to sync lists across devices
          </a>
        )}
      </div>

      <a
        href="/account"
        onClick={e => {
          e.preventDefault();
          onNavigate('/account');
        }}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-blue-900"
      >
        <User className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{readerSession ? readerSession.profile.displayName : 'Reader Account'}</span>
      </a>
    </div>
  );
};
