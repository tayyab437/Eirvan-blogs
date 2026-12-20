import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Clock,
  FolderPlus,
  History,
  ListChecks,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon
} from 'lucide-react';
import type { Article } from '../../types/blog';
import type { PublicAffiliateCatalogBundle } from '../../types/affiliate';
import type { PublicSponsorshipBundle } from '../../types/sponsorship';
import type {
  NewsletterSubscriber,
  ReaderBookmark,
  ReaderReadingHistoryEntry,
  ReaderReadingList
} from '../../types/community';
import { CATEGORY_HUBS } from '../../data/categories';
import { DEFAULT_NEWSLETTER_CONSENT_STATEMENT } from '../../data/communityDefaults';
import {
  computePersonalizedRecommendations,
  resolveArticleIdsAgainstLiveCatalog,
  resolveSavedArticlesWithLiveCatalog
} from '../../utils/communitySecurity';
import {
  buildAffiliateOutboundHref,
  buildAffiliateProductPath,
  formatAffiliatePrice
} from '../../utils/affiliateSecurity';
import { getArticlePath, type RouteState } from '../../utils/router';
import {
  cancelReaderAccountDeletion,
  loginReaderWithEmail,
  loginReaderWithGoogle,
  logoutReader,
  refreshReaderVerificationStatus,
  registerReaderAccount,
  requestReaderAccountDeletion,
  resendReaderVerificationEmail,
  sendReaderPasswordReset,
  updateReaderProfilePreferences,
  type ReaderSessionState
} from '../../services/reader-auth-service';
import {
  clearReaderHistory,
  createReaderList,
  deleteReaderList,
  fetchReaderReadingHistory,
  removeReaderBookmark,
  removeReaderHistoryEntry,
  updateReaderListArticles
} from '../../services/reader-library-service';
import {
  fetchReaderNewsletterStatus,
  processNewsletterTokenAction,
  subscribeToNewsletter,
  unsubscribeSignedInReaderNewsletter
} from '../../services/newsletter-service';
import { AffiliateDisclosureNotice } from '../affiliate/AffiliateDisclosureNotice';
import { SponsoredPlacementCard } from '../sponsorship/SponsoredPlacementCard';

interface ReaderAccountPageProps {
  route: RouteState;
  articles: Article[];
  affiliateData: PublicAffiliateCatalogBundle | null;
  sponsorshipData: PublicSponsorshipBundle | null;
  readerSession: ReaderSessionState | null;
  authLoading: boolean;
  bookmarks: ReaderBookmark[];
  lists: ReaderReadingList[];
  onBookmarksChange: (next: ReaderBookmark[]) => void;
  onListsChange: (next: ReaderReadingList[]) => void;
  onSessionRefresh: (next: ReaderSessionState | null) => void;
  onNavigate: (url: string) => void;
}

type AccountTab = 'overview' | 'library' | 'history' | 'settings';
type AuthMode = 'login' | 'register' | 'reset';

export const ReaderAccountPage: React.FC<ReaderAccountPageProps> = ({
  route,
  articles,
  affiliateData,
  sponsorshipData,
  readerSession,
  authLoading,
  bookmarks,
  lists,
  onBookmarksChange,
  onListsChange,
  onSessionRefresh,
  onNavigate
}) => {
  const [activeTab, setActiveTab] = useState<AccountTab>('overview');
  const [authMode, setAuthMode] = useState<AuthMode>('login');

  // Auth forms
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [regTopics, setRegTopics] = useState<string[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Token action banner (?newsletterAction=confirm|unsubscribe&id=...&token=...)
  const [tokenBanner, setTokenBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reading history
  const [history, setHistory] = useState<ReaderReadingHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyClearing, setHistoryClearing] = useState(false);

  // Lists creation & library/history feedback
  const [newListTitle, setNewListTitle] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [listBusy, setListBusy] = useState(false);
  const [libraryFeedback, setLibraryFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile & Newsletter settings
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCategories, setEditCategories] = useState<string[]>([]);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const [newsletterSub, setNewsletterSub] = useState<NewsletterSubscriber | null>(null);
  const [newsletterResultMeta, setNewsletterResultMeta] = useState<{
    status: 'pending' | 'verified' | 'unsubscribed';
    emailDelivered: boolean;
    smtpConfigured: boolean;
  } | null>(null);
  const [newsletterConsent, setNewsletterConsent] = useState(false);
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletterFeedback, setNewsletterFeedback] = useState('');

  // Handle newsletter confirm / unsubscribe links
  useEffect(() => {
    const action = route.queryParams?.newsletterAction;
    const id = route.queryParams?.id;
    const token = route.queryParams?.token;
    if ((action === 'confirm' || action === 'unsubscribe') && id && token) {
      let active = true;
      processNewsletterTokenAction({ action, id, token }).then(res => {
        if (!active) return;
        setTokenBanner({
          type: res.ok ? 'success' : 'error',
          text: res.message
        });
      });
      return () => {
        active = false;
      };
    }
  }, [route.queryParams?.newsletterAction, route.queryParams?.id, route.queryParams?.token]);

  // Sync profile edit fields & load history + newsletter status
  useEffect(() => {
    if (!readerSession) {
      setHistory([]);
      setNewsletterSub(null);
      setNewsletterResultMeta(null);
      return;
    }
    setEditName(readerSession.profile.displayName);
    setEditBio(readerSession.profile.bio || '');
    setEditCategories(readerSession.profile.preferredCategories || []);

    let cancelled = false;
    setHistoryLoading(true);
    const shouldFetchNewsletter = Boolean(
      readerSession.profile.email && readerSession.profile.emailVerified
    );
    Promise.all([
      fetchReaderReadingHistory(readerSession.user.uid).catch(() => []),
      shouldFetchNewsletter
        ? fetchReaderNewsletterStatus(readerSession.user.uid, readerSession.profile.email).catch(() => null)
        : Promise.resolve(null)
    ]).then(([histRows, subDoc]) => {
      if (cancelled) return;
      setHistory(histRows);
      setNewsletterSub(subDoc);
      setHistoryLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [readerSession]);

  const resolvedBookmarks = useMemo(
    () => resolveSavedArticlesWithLiveCatalog(bookmarks, articles),
    [bookmarks, articles]
  );

  const resolvedHistory = useMemo(
    () => resolveSavedArticlesWithLiveCatalog(history, articles),
    [history, articles]
  );

  const resolvedLists = useMemo(() => {
    return lists.map(list => ({
      list,
      resolved: resolveArticleIdsAgainstLiveCatalog(list.articleIds, articles)
    }));
  }, [lists, articles]);

  const recommendations = useMemo(() => {
    return computePersonalizedRecommendations({
      articles,
      preferredCategories: readerSession?.profile.preferredCategories || [],
      history: resolvedHistory.validEntries,
      bookmarkedArticleIds: resolvedBookmarks.validEntries.map(b => b.articleId),
      affiliateData,
      sponsorshipData
    });
  }, [
    articles,
    readerSession?.profile.preferredCategories,
    resolvedHistory.validEntries,
    resolvedBookmarks.validEntries,
    affiliateData,
    sponsorshipData
  ]);

  const toggleCategory = (catName: string, current: string[], setter: (next: string[]) => void) => {
    if (current.includes(catName)) {
      setter(current.filter(c => c !== catName));
    } else if (current.length < 10) {
      setter([...current, catName]);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        const session = await loginReaderWithEmail(emailInput, passwordInput);
        onSessionRefresh(session);
      } else if (authMode === 'register') {
        const session = await registerReaderAccount({
          email: emailInput,
          password: passwordInput,
          displayName: displayNameInput,
          preferredCategories: regTopics
        });
        onSessionRefresh(session);
        setAuthNotice('Account created. A verification link has been dispatched to your email.');
      } else {
        await sendReaderPasswordReset(emailInput);
        setAuthNotice('Password reset instructions sent if the email matches an existing account.');
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Authentication request failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const session = await loginReaderWithGoogle();
      onSessionRefresh(session);
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in could not be completed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setAuthError('');
    setAuthNotice('');
    try {
      await resendReaderVerificationEmail();
      setAuthNotice('Verification email sent. Check your inbox and then click Refresh Verification Status.');
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to send verification email right now.');
    }
  };

  const handleRefreshVerification = async () => {
    if (!readerSession) return;
    setAuthError('');
    setAuthNotice('');
    try {
      const updated = await refreshReaderVerificationStatus();
      if (updated) {
        onSessionRefresh({ user: readerSession.user, profile: updated });
        setAuthNotice(
          updated.emailVerified
            ? 'Email verification confirmed.'
            : 'Email still shows unverified. Complete the link in your inbox, then refresh again.'
        );
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Could not refresh verification status.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerSession) return;
    setProfileSaving(true);
    setProfileMsg('');
    try {
      const updated = await updateReaderProfilePreferences(readerSession.user.uid, {
        displayName: editName,
        bio: editBio,
        preferredCategories: editCategories
      });
      onSessionRefresh({ user: readerSession.user, profile: updated });
      setProfileMsg('Reader profile & topic interests updated.');
    } catch (err: any) {
      setProfileMsg(err?.message || 'Unable to save profile updates.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleRequestDeletion = async () => {
    if (!readerSession) return;
    setProfileSaving(true);
    setProfileMsg('');
    try {
      const updated = await requestReaderAccountDeletion(readerSession.user.uid);
      onSessionRefresh({ user: readerSession.user, profile: updated });
      setProfileMsg('Account deletion request recorded for editorial data review.');
    } catch (err: any) {
      setProfileMsg(err?.message || 'Failed to record deletion request.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCancelDeletion = async () => {
    if (!readerSession) return;
    setProfileSaving(true);
    setProfileMsg('');
    try {
      const updated = await cancelReaderAccountDeletion(readerSession.user.uid);
      onSessionRefresh({ user: readerSession.user, profile: updated });
      setProfileMsg('Account deletion request cancelled.');
    } catch (err: any) {
      setProfileMsg(err?.message || 'Failed to cancel deletion request.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerSession || !newListTitle.trim()) return;
    setListBusy(true);
    setLibraryFeedback(null);
    try {
      const created = await createReaderList(readerSession.user.uid, {
        title: newListTitle,
        description: newListDesc
      });
      onListsChange([created, ...lists]);
      setNewListTitle('');
      setNewListDesc('');
      setLibraryFeedback({ type: 'success', text: `Reading list "${created.title}" created.` });
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to create reading list right now.'
      });
    } finally {
      setListBusy(false);
    }
  };

  const handleRemoveBookmark = async (articleId: string) => {
    if (!readerSession) return;
    setLibraryFeedback(null);
    try {
      await removeReaderBookmark(readerSession.user.uid, articleId);
      onBookmarksChange(bookmarks.filter(b => b.articleId !== articleId));
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to remove bookmark right now.'
      });
    }
  };

  const handleRemoveFromList = async (list: ReaderReadingList, articleId: string) => {
    if (!readerSession) return;
    setLibraryFeedback(null);
    try {
      const updated = await updateReaderListArticles(
        readerSession.user.uid,
        list.id,
        list.articleIds.filter(id => id !== articleId)
      );
      if (updated) {
        onListsChange(lists.map(l => (l.id === list.id ? updated : l)));
      }
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to remove article from reading list.'
      });
    }
  };

  const handleDeleteList = async (listId: string) => {
    setLibraryFeedback(null);
    try {
      await deleteReaderList(listId);
      onListsChange(lists.filter(l => l.id !== listId));
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to delete reading list right now.'
      });
    }
  };

  const handleRemoveHistoryItem = async (articleId: string) => {
    if (!readerSession) return;
    setLibraryFeedback(null);
    try {
      await removeReaderHistoryEntry(readerSession.user.uid, articleId);
      setHistory(prev => prev.filter(h => h.articleId !== articleId));
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to remove reading history entry.'
      });
    }
  };

  const handleClearHistory = async () => {
    if (!readerSession || historyClearing || history.length === 0) return;
    setHistoryClearing(true);
    setLibraryFeedback(null);
    try {
      const cleared = await clearReaderHistory(readerSession.user.uid);
      setHistory([]);
      setLibraryFeedback({
        type: 'success',
        text: `Cleared ${cleared} reading history ${cleared === 1 ? 'entry' : 'entries'}.`
      });
    } catch (err: any) {
      setLibraryFeedback({
        type: 'error',
        text: err?.message || 'Unable to clear reading history right now.'
      });
    } finally {
      setHistoryClearing(false);
    }
  };

  const handleNewsletterSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerSession?.profile.email) return;
    setNewsletterBusy(true);
    setNewsletterFeedback('');
    try {
      const res = await subscribeToNewsletter({
        email: readerSession.profile.email,
        consentGranted: newsletterConsent,
        consentStatement: DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
        source: 'account',
        preferredTopics: readerSession.profile.preferredCategories,
        uid: readerSession.user.uid
      });
      setNewsletterFeedback(res.message);
      if (res.ok) {
        setNewsletterResultMeta({
          status: res.status || 'pending',
          emailDelivered: Boolean(res.emailDelivered),
          smtpConfigured: Boolean(res.smtpConfigured)
        });
      }
      if (res.ok && readerSession.profile.emailVerified) {
        const refreshed = await fetchReaderNewsletterStatus(
          readerSession.user.uid,
          readerSession.profile.email
        );
        if (refreshed) setNewsletterSub(refreshed);
      }
    } catch (err: any) {
      setNewsletterFeedback(err?.message || 'Unable to update newsletter subscription right now.');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const handleNewsletterUnsubscribe = async () => {
    if (!readerSession?.profile.email) return;
    setNewsletterBusy(true);
    setNewsletterFeedback('');
    try {
      const updated = await unsubscribeSignedInReaderNewsletter(readerSession.profile.email);
      setNewsletterSub(updated);
      setNewsletterResultMeta(null);
      setNewsletterFeedback('Your newsletter subscription has been set to unsubscribed.');
    } catch (err: any) {
      setNewsletterFeedback(err?.message || 'Unable to unsubscribe right now.');
    } finally {
      setNewsletterBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      {tokenBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            tokenBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{tokenBanner.text}</span>
          <button
            type="button"
            onClick={() => setTokenBanner(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {authLoading ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center space-y-3">
          <div className="w-7 h-7 border-2 border-stone-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-stone-500">Loading your reader session…</p>
        </div>
      ) : !readerSession ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <span className="inline-block text-[11px] font-mono uppercase tracking-[0.2em] text-blue-900 font-semibold">
              EIRVAN Reader Membership
            </span>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 leading-tight">
              Your Cloud Library, Discussions &amp; Curated Briefings
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Sign in to sync bookmarks across devices, curate multi-topic reading lists, track
              articles read, participate in moderated discussions, and personalize research
              recommendations.
            </p>
            <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 space-y-2 text-xs text-stone-600">
              <div className="flex items-center gap-2 font-semibold text-stone-900">
                <ShieldCheck className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <span>Ad-Free Account Workspace</span>
              </div>
              <p>
                Display advertising scripts and ad slots are disabled inside Reader Account pages.
                Your private bookmarks and reading history remain strictly scoped to your account.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
            <div className="flex border-b border-stone-200 gap-4">
              {(
                [
                  ['login', 'Sign In'],
                  ['register', 'Create Account'],
                  ['reset', 'Reset Password']
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAuthMode(mode);
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
                    authMode === mode
                      ? 'border-blue-900 text-stone-900'
                      : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {authNotice}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={displayNameInput}
                    onChange={e => setDisplayNameInput(e.target.value)}
                    placeholder="e.g. Jordan Patel"
                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={e => setEmailInput(e.target.value)}
                  placeholder="reader@domain.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>

              {authMode !== 'reset' && (
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passwordInput}
                    onChange={e => setPasswordInput(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              )}

              {authMode === 'register' && (
                <div>
                  <span className="block text-xs font-semibold text-stone-700 mb-2">
                    Topic Interests (optional)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORY_HUBS.map(hub => {
                      const active = regTopics.includes(hub.name);
                      return (
                        <button
                          key={hub.id}
                          type="button"
                          onClick={() => toggleCategory(hub.name, regTopics, setRegTopics)}
                          className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                            active
                              ? 'bg-stone-900 text-white border-stone-900'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {hub.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-stone-900 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {authBusy
                  ? 'Processing…'
                  : authMode === 'login'
                    ? 'Sign In to Reader Account'
                    : authMode === 'register'
                      ? 'Create Reader Account'
                      : 'Send Password Reset Email'}
              </button>
            </form>

            {authMode !== 'reset' && (
              <div className="pt-4 border-t border-stone-200 space-y-3">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleSignIn}
                  className="w-full py-2.5 px-4 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-sm font-semibold transition-colors"
                >
                  Continue with Google
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Reader Header Card */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xs">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <UserIcon className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <h1 className="text-2xl font-serif font-bold text-stone-900">
                  {readerSession.profile.displayName}
                </h1>
                {readerSession.profile.emailVerified ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    Verified Email
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                    Email Unverified
                  </span>
                )}
                {readerSession.profile.status === 'suspended' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800">
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    Comments Restricted
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500">{readerSession.profile.email}</p>
              {readerSession.profile.bio && (
                <p className="text-sm text-stone-700 pt-1 max-w-2xl">{readerSession.profile.bio}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!readerSession.profile.emailVerified && (
                <>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                  >
                    Resend Verification
                  </button>
                  <button
                    type="button"
                    onClick={handleRefreshVerification}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Refresh Status
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => logoutReader().then(() => onSessionRefresh(null))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-900 hover:text-white text-xs font-semibold transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </div>

          {(authError || authNotice) && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs ${
                authError
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {authError || authNotice}
            </div>
          )}

          {readerSession.profile.status === 'suspended' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <strong>Account Commenting Suspended:</strong>{' '}
                {readerSession.profile.suspensionReason ||
                  'Your reader account cannot submit new comments right now. Your saved library remains accessible.'}
              </div>
            </div>
          )}

          {/* Dashboard Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
            {(
              [
                ['overview', 'Personalized Hub', Sparkles],
                ['library', `Saved & Lists (${resolvedBookmarks.validEntries.length})`, Bookmark],
                ['history', `Reading History (${resolvedHistory.validEntries.length})`, History],
                ['settings', 'Profile & Newsletter', Mail]
              ] as const
            ).map(([tabKey, label, Icon]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === tabKey
                    ? 'bg-stone-900 text-white'
                    : 'bg-white border border-stone-200 text-stone-700 hover:border-stone-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: Personalized Recommendations */}
          {activeTab === 'overview' && (
            <div className="space-y-10">
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Recommended Briefings For You
                    </h2>
                    <p className="text-xs text-stone-500">
                      Ranked from your selected topic interests and recent reading history.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="text-xs font-semibold text-blue-900 hover:underline"
                  >
                    Tune Topic Interests
                  </button>
                </div>

                {recommendations.recommendedArticles.length === 0 ? (
                  <p className="text-sm text-stone-500">No unread articles available right now.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {recommendations.recommendedArticles.map(art => (
                      <article
                        key={art.id}
                        className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-4 hover:border-stone-400 transition-colors"
                      >
                        <div className="space-y-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-blue-900 font-semibold">
                            {art.category}
                          </span>
                          <h3 className="text-lg font-serif font-bold text-stone-900 leading-snug">
                            <a
                              href={getArticlePath(art.slug)}
                              onClick={e => {
                                e.preventDefault();
                                onNavigate(getArticlePath(art.slug));
                              }}
                              className="hover:text-blue-900 transition-colors"
                            >
                              {art.title}
                            </a>
                          </h3>
                          <p className="text-xs text-stone-600 line-clamp-2">{art.summary}</p>
                        </div>
                        <div className="flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-stone-100">
                          <span>{art.readTimeMinutes || 6} min read</span>
                          <a
                            href={getArticlePath(art.slug)}
                            onClick={e => {
                              e.preventDefault();
                              onNavigate(getArticlePath(art.slug));
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-stone-900 hover:text-blue-900"
                          >
                            Read Dispatch <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Affiliate Marketing Integration in Reader Hub */}
              {recommendations.affiliateRecommendations.length > 0 && (
                <section className="space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-xl font-serif font-bold text-stone-900">
                      Recommended Hardware &amp; Partner Resources
                    </h2>
                    <AffiliateDisclosureNotice
                      text={affiliateData?.settings.affiliateDisclosureText}
                      compact
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {recommendations.affiliateRecommendations.map(({ product, offers }) => {
                      const leadOffer = offers[0];
                      const formattedPrice = formatAffiliatePrice(
                        leadOffer?.offer.currentPrice ?? product.displayPrice,
                        leadOffer?.offer.currency || product.currency
                      );
                      const detailUrl = buildAffiliateProductPath(product.slug);
                      return (
                        <div
                          key={product.id}
                          className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2">
                            {product.mainImageUrl && (
                              <img
                                src={product.mainImageUrl}
                                alt={product.title}
                                loading="lazy"
                                className="w-full h-36 object-cover rounded-lg border border-stone-100"
                              />
                            )}
                            <span className="text-[10px] font-mono uppercase tracking-wider text-stone-500">
                              Affiliate Partner Catalog
                            </span>
                            <h3 className="text-base font-serif font-bold text-stone-900 leading-snug">
                              {product.title}
                            </h3>
                            <p className="text-xs text-stone-600 line-clamp-2">
                              {product.shortDescription}
                            </p>
                          </div>
                          <div className="space-y-2.5 pt-2 border-t border-stone-100">
                            {formattedPrice && (
                              <div className="text-sm font-semibold text-stone-900">
                                {formattedPrice}
                              </div>
                            )}
                            <div className="flex flex-wrap gap-2">
                              {leadOffer && (
                                <a
                                  href={buildAffiliateOutboundHref({
                                    productId: product.id,
                                    offerId: leadOffer.offer.id,
                                    affiliateUrl: leadOffer.offer.affiliateUrl,
                                    placement: 'reader-account',
                                    source: 'store'
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer sponsored"
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold transition-colors"
                                >
                                  <span>{leadOffer.buttonLabel}</span>
                                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                              <a
                                href={detailUrl}
                                onClick={e => {
                                  e.preventDefault();
                                  onNavigate(detailUrl);
                                }}
                                className="inline-flex items-center px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold"
                              >
                                Details
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Active Sponsored Partners Integration in Reader Hub */}
              {(recommendations.sponsoredPlacements.length > 0 ||
                recommendations.sponsoredProducts.length > 0) && (
                <section className="space-y-4">
                  <h2 className="text-xl font-serif font-bold text-stone-900">
                    Active Sponsored Partners
                  </h2>
                  <div className="space-y-4">
                    {recommendations.sponsoredPlacements.map(plc => {
                      const camp = sponsorshipData?.campaigns.find(c => c.id === plc.campaignId);
                      return (
                        <SponsoredPlacementCard
                          key={plc.id}
                          placement={plc}
                          campaign={camp}
                          settings={sponsorshipData?.settings}
                          source="homepage"
                        />
                      );
                    })}
                    {recommendations.sponsoredProducts.map(sp => {
                      const camp = sponsorshipData?.campaigns.find(c => c.id === sp.campaignId);
                      return (
                        <SponsoredPlacementCard
                          key={sp.id}
                          product={sp}
                          campaign={camp}
                          settings={sponsorshipData?.settings}
                          source="store"
                        />
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 2: Cloud Bookmarks & Reading Lists */}
          {activeTab === 'library' && (
            <div className="space-y-4">
              {libraryFeedback && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                    libraryFeedback.type === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  <span>{libraryFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setLibraryFeedback(null)}
                    className="font-semibold underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-serif font-bold text-stone-900">Cloud Bookmarks</h2>
                  {resolvedBookmarks.staleArticleIds.length > 0 && (
                    <span className="text-[11px] text-stone-500">
                      {resolvedBookmarks.staleArticleIds.length} archived/draft entry hidden
                    </span>
                  )}
                </div>

                {resolvedBookmarks.liveArticles.length === 0 ? (
                  <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-6 text-sm text-stone-600">
                    No published bookmarked articles yet. Use the Save button on any dispatch.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {resolvedBookmarks.liveArticles.map(art => (
                      <div
                        key={art.id}
                        className="rounded-xl border border-stone-200 bg-white p-4 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-900 font-semibold">
                            {art.category}
                          </span>
                          <h3 className="text-sm font-serif font-bold text-stone-900">
                            <a
                              href={getArticlePath(art.slug)}
                              onClick={e => {
                                e.preventDefault();
                                onNavigate(getArticlePath(art.slug));
                              }}
                              className="hover:text-blue-900"
                            >
                              {art.title}
                            </a>
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveBookmark(art.id)}
                          className="p-1.5 text-stone-400 hover:text-rose-700"
                          title="Remove bookmark"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 space-y-5">
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Custom Reading Lists
                </h2>

                <form
                  onSubmit={handleCreateList}
                  className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                    <FolderPlus className="w-4 h-4 text-blue-900" aria-hidden="true" />
                    <span>Create New Reading List</span>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={newListTitle}
                    onChange={e => setNewListTitle(e.target.value)}
                    placeholder="List title (e.g. Photonics Research)"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={newListDesc}
                    onChange={e => setNewListDesc(e.target.value)}
                    placeholder="Optional short description"
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    disabled={listBusy}
                    className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-blue-900 transition-colors"
                  >
                    Create List
                  </button>
                </form>

                {resolvedLists.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    No reading lists created yet. You can add articles directly from any article
                    toolbar.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {resolvedLists.map(({ list, resolved }) => (
                      <div
                        key={list.id}
                        className="rounded-xl border border-stone-200 bg-white p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <ListChecks className="w-4 h-4 text-blue-900" aria-hidden="true" />
                              <h3 className="text-base font-serif font-bold text-stone-900">
                                {list.title}
                              </h3>
                            </div>
                            {list.description && (
                              <p className="text-xs text-stone-500 mt-0.5">{list.description}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteList(list.id)}
                            className="text-xs text-stone-500 hover:text-rose-700 font-semibold"
                          >
                            Delete
                          </button>
                        </div>

                        {resolved.articles.length === 0 ? (
                          <p className="text-xs text-stone-500 italic">
                            No published articles in this list.
                          </p>
                        ) : (
                          <ul className="divide-y divide-stone-100">
                            {resolved.articles.map(art => (
                              <li
                                key={art.id}
                                className="py-2 flex items-center justify-between gap-3 text-xs"
                              >
                                <a
                                  href={getArticlePath(art.slug)}
                                  onClick={e => {
                                    e.preventDefault();
                                    onNavigate(getArticlePath(art.slug));
                                  }}
                                  className="font-medium text-stone-800 hover:text-blue-900 truncate"
                                >
                                  {art.title}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFromList(list, art.id)}
                                  className="text-stone-400 hover:text-rose-700 shrink-0"
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            </div>
          )}

          {/* TAB 3: Reading History */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              {libraryFeedback && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                    libraryFeedback.type === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  <span>{libraryFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setLibraryFeedback(null)}
                    className="font-semibold underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-serif font-bold text-stone-900">
                    Reading History &amp; Recently Read
                  </h2>
                  <p className="text-xs text-stone-500">
                    Private per-reader visit log sorted by most recently read (5-minute revisit cooldown)
                  </p>
                </div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    disabled={historyClearing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{historyClearing ? 'Clearing…' : 'Clear History'}</span>
                  </button>
                )}
              </div>

              {historyLoading ? (
                <p className="text-sm text-stone-500">Loading reading history…</p>
              ) : resolvedHistory.validEntries.length === 0 ? (
                <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-6 text-sm text-stone-600">
                  Your reading history is empty. Published dispatches you read while signed in will
                  appear here.
                </div>
              ) : (
                <div className="space-y-3">
                  {resolvedHistory.validEntries.map((entry, idx) => {
                    const art = resolvedHistory.liveArticles[idx];
                    if (!art) return null;
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-stone-200 bg-white p-4 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-[11px] text-stone-500">
                            <span className="font-mono uppercase text-blue-900 font-semibold">
                              {art.category}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              Last read {new Date(entry.lastViewedAt).toLocaleDateString()}
                            </span>
                            <span>•</span>
                            <span>{entry.viewCount} visit(s)</span>
                          </div>
                          <h3 className="text-sm font-serif font-bold text-stone-900 truncate">
                            <a
                              href={getArticlePath(art.slug)}
                              onClick={e => {
                                e.preventDefault();
                                onNavigate(getArticlePath(art.slug));
                              }}
                              className="hover:text-blue-900"
                            >
                              {art.title}
                            </a>
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveHistoryItem(art.id)}
                          className="text-xs text-stone-500 hover:text-rose-700 font-semibold shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Profile & Newsletter Settings */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveProfile}
                className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-6 space-y-5"
              >
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Profile &amp; Topic Interests
                </h2>

                {profileMsg && (
                  <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-3.5 py-2.5 text-xs text-stone-800">
                    {profileMsg}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Public Display Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Reader Bio (optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={editBio}
                    onChange={e => setEditBio(e.target.value)}
                    placeholder="Research areas or industries you follow…"
                    className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-stone-700 mb-2">
                    Preferred Editorial Categories
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORY_HUBS.map(hub => {
                      const active = editCategories.includes(hub.name);
                      return (
                        <button
                          key={hub.id}
                          type="button"
                          onClick={() =>
                            toggleCategory(hub.name, editCategories, setEditCategories)
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                            active
                              ? 'bg-stone-900 text-white border-stone-900'
                              : 'bg-white text-stone-700 border-stone-300'
                          }`}
                        >
                          {hub.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="submit"
                      disabled={profileSaving}
                      className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-stone-900 text-white text-xs font-semibold transition-colors"
                    >
                      {profileSaving ? 'Saving…' : 'Save Preferences'}
                    </button>

                    {readerSession.profile.deletionRequested ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-semibold text-amber-800">
                          Deletion Request Queued
                          {readerSession.profile.deletionRequestedAt
                            ? ` (${new Date(readerSession.profile.deletionRequestedAt).toLocaleDateString()})`
                            : ''}
                        </span>
                        <button
                          type="button"
                          disabled={profileSaving}
                          onClick={handleCancelDeletion}
                          className="text-xs font-semibold text-stone-700 hover:text-stone-900 underline"
                        >
                          Cancel Deletion Request
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={profileSaving}
                        onClick={handleRequestDeletion}
                        className="text-xs font-semibold text-rose-700 hover:underline"
                      >
                        Request Account Deletion
                      </button>
                    )}
                  </div>
                  {readerSession.profile.deletionRequested && (
                    <p className="text-[11px] text-stone-500 leading-relaxed">
                      Admins can purge your saved Firestore profile, bookmarks, lists, and history. Removing the Firebase Authentication sign-in credential itself requires Firebase Console admin review.
                    </p>
                  )}
                </div>
              </form>

              <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Newsletter Dispatch Status
                </h2>

                {(() => {
                  const effectiveNewsletterStatus =
                    newsletterSub?.status || newsletterResultMeta?.status || null;
                  const statusLabel =
                    effectiveNewsletterStatus === 'verified'
                      ? 'Confirmed Subscription'
                      : effectiveNewsletterStatus === 'pending'
                        ? 'Pending Confirmation'
                        : effectiveNewsletterStatus === 'unsubscribed'
                          ? 'Unsubscribed'
                          : 'Not Subscribed';
                  const statusTone =
                    effectiveNewsletterStatus === 'verified'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : effectiveNewsletterStatus === 'pending'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-stone-100 text-stone-700 border-stone-200';
                  return (
                    <>
                      <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">Subscriber Email</span>
                          <span className="font-mono text-stone-900 truncate">
                            {readerSession.profile.email || '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">Account Email</span>
                          <span className="font-semibold text-stone-800">
                            {readerSession.profile.emailVerified
                              ? 'Verified'
                              : 'Pending Account Verification'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">Newsletter Status</span>
                          <span
                            className={`px-2 py-0.5 rounded border font-mono text-[11px] uppercase font-semibold ${statusTone}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      </div>

                      {!readerSession.profile.emailVerified && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                          Verify your reader account email above to view or unsubscribe synced newsletter records. You can still submit a subscription request below.
                        </div>
                      )}

                      {effectiveNewsletterStatus === 'pending' &&
                        !newsletterResultMeta?.emailDelivered && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900 leading-relaxed">
                            {newsletterResultMeta?.smtpConfigured
                              ? 'Awaiting double opt-in confirmation. Your request is not marked confirmed yet.'
                              : 'Outbound confirmation emails are not operational while SMTP/ESP is unconfigured on this server; this request remains in Pending Confirmation status until confirmed.'}
                          </div>
                        )}
                    </>
                  );
                })()}

                {newsletterFeedback && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-800">
                    {newsletterFeedback}
                  </div>
                )}

                {readerSession.profile.emailVerified &&
                newsletterSub &&
                newsletterSub.status !== 'unsubscribed' ? (
                  <button
                    type="button"
                    disabled={newsletterBusy}
                    onClick={handleNewsletterUnsubscribe}
                    className="w-full py-2.5 px-4 rounded-lg border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold transition-colors"
                  >
                    {newsletterBusy ? 'Updating…' : 'Unsubscribe from Newsletter'}
                  </button>
                ) : (
                  <form onSubmit={handleNewsletterSubscribe} className="space-y-3">
                    <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newsletterConsent}
                        onChange={e => setNewsletterConsent(e.target.checked)}
                        className="mt-0.5 rounded border-stone-300"
                      />
                      <span>{DEFAULT_NEWSLETTER_CONSENT_STATEMENT}</span>
                    </label>
                    <button
                      type="submit"
                      disabled={newsletterBusy || !newsletterConsent}
                      className="w-full py-2.5 px-4 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      {newsletterBusy ? 'Recording…' : 'Submit Subscription Request'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
