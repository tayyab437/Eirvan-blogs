import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  Flag,
  Users,
  Mail,
  Settings,
  Check,
  X,
  Trash2,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import type { AdminUser } from '../../services/auth-service';
import type {
  ArticleComment,
  CommentModerationStatus,
  CommentReport,
  CommunityAdminSummary,
  CommunitySettings,
  NewsletterStatus,
  NewsletterSubscriber,
  ReaderProfile
} from '../../types/community';
import { DEFAULT_COMMUNITY_SETTINGS } from '../../data/communityDefaults';
import { buildSubscribersCsv, computeCommunityAnalytics } from '../../utils/communitySecurity';
import {
  deleteCommentAdmin,
  fetchAllCommentsAdmin,
  fetchCommentReportsAdmin,
  fetchCommunitySettings,
  moderateCommentAdmin,
  resolveCommentReportAdmin,
  saveCommunitySettingsAdmin
} from '../../services/comments-service';
import {
  clearReaderDeletionRequestAdmin,
  fetchAllReaderProfilesAdmin,
  purgeReaderFirestoreDataAdmin,
  setReaderSuspensionAdmin
} from '../../services/reader-auth-service';
import {
  deleteNewsletterSubscriberAdmin,
  downloadSubscribersCsvFromServer,
  fetchNewsletterSubscribersAdmin,
  updateNewsletterSubscriberStatusAdmin
} from '../../services/newsletter-service';

type SubTab = 'comments' | 'reports' | 'readers' | 'newsletter' | 'settings';

export interface CommunityManagerProps {
  adminUser: AdminUser;
  onNotify?: (message: string) => void;
}

export const CommunityManager: React.FC<CommunityManagerProps> = ({
  adminUser,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<SubTab>('comments');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  const [comments, setComments] = useState<ArticleComment[]>([]);
  const [reports, setReports] = useState<CommentReport[]>([]);
  const [readers, setReaders] = useState<ReaderProfile[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [settings, setSettings] = useState<CommunitySettings>(DEFAULT_COMMUNITY_SETTINGS);

  const [commentFilter, setCommentFilter] = useState<CommentModerationStatus | 'all'>('pending');
  const [moderationNotes, setModerationNotes] = useState<Record<string, string>>({});
  const [subscriberFilter, setSubscriberFilter] = useState<NewsletterStatus | 'all'>('all');
  const [suspensionReasons, setSuspensionReasons] = useState<Record<string, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  const reportActionError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error && err.message ? err.message : fallback;
    setActionError(msg);
    onNotify?.(msg);
  };

  const loadAll = async () => {
    setLoading(true);
    setLoadError('');
    setActionError('');
    try {
      const [cmts, rpts, rdrs, subs, cfg] = await Promise.all([
        fetchAllCommentsAdmin(),
        fetchCommentReportsAdmin(),
        fetchAllReaderProfilesAdmin(),
        fetchNewsletterSubscribersAdmin(),
        fetchCommunitySettings()
      ]);
      setComments(cmts);
      setReports(rpts);
      setReaders(rdrs);
      setSubscribers(subs);
      setSettings(cfg);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load community moderation data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const summary: CommunityAdminSummary = useMemo(() => {
    return {
      totalReaders: readers.length,
      activeReaders: readers.filter(r => r.status === 'active').length,
      suspendedReaders: readers.filter(r => r.status === 'suspended').length,
      deletionRequests: readers.filter(r => Boolean(r.deletionRequested)).length,
      totalComments: comments.length,
      pendingComments: comments.filter(c => c.status === 'pending').length,
      approvedComments: comments.filter(c => c.status === 'approved').length,
      rejectedComments: comments.filter(c => c.status === 'rejected').length,
      openReports: reports.filter(r => r.status === 'open').length,
      totalSubscribers: subscribers.length,
      verifiedSubscribers: subscribers.filter(s => s.status === 'verified').length,
      pendingSubscribers: subscribers.filter(s => s.status === 'pending').length,
      unsubscribedCount: subscribers.filter(s => s.status === 'unsubscribed').length
    };
  }, [readers, comments, reports, subscribers]);

  const analytics = useMemo(
    () =>
      computeCommunityAnalytics({
        comments,
        subscribers,
        preferredCategoryLists: readers
          .filter(r => r.status === 'active')
          .map(r => r.preferredCategories || [])
      }),
    [comments, subscribers, readers]
  );

  const filteredComments = useMemo(() => {
    if (commentFilter === 'all') return comments;
    return comments.filter(c => c.status === commentFilter);
  }, [comments, commentFilter]);

  const filteredSubscribers = useMemo(() => {
    if (subscriberFilter === 'all') return subscribers;
    return subscribers.filter(s => s.status === subscriberFilter);
  }, [subscribers, subscriberFilter]);

  const handleModerateComment = async (
    commentId: string,
    status: CommentModerationStatus
  ) => {
    setActionError('');
    try {
      const note = moderationNotes[commentId] || '';
      await moderateCommentAdmin({
        commentId,
        status,
        moderationNote: note,
        moderatorUid: adminUser.uid
      });
      setComments(prev =>
        prev.map(c =>
          c.id === commentId
            ? { ...c, status, ...(note ? { moderationNote: note } : {}), moderatedByUid: adminUser.uid }
            : c
        )
      );
      onNotify?.(`Comment marked ${status}.`);
    } catch (err) {
      reportActionError(err, 'Unable to update comment moderation status.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setActionError('');
    try {
      await deleteCommentAdmin(commentId);
      setComments(prev => prev.filter(c => c.id !== commentId));
      onNotify?.('Comment deleted.');
    } catch (err) {
      reportActionError(err, 'Unable to delete comment.');
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'resolved' | 'dismissed'
  ) => {
    setActionError('');
    try {
      await resolveCommentReportAdmin({
        reportId,
        status,
        adminUid: adminUser.uid
      });
      setReports(prev =>
        prev.map(r => (r.id === reportId ? { ...r, status, resolvedByUid: adminUser.uid } : r))
      );
      onNotify?.(`Report marked ${status}.`);
    } catch (err) {
      reportActionError(err, 'Unable to resolve comment report.');
    }
  };

  const handleToggleReaderSuspension = async (reader: ReaderProfile) => {
    setActionError('');
    try {
      const nextSuspend = reader.status !== 'suspended';
      const reason = suspensionReasons[reader.uid] || '';
      await setReaderSuspensionAdmin(reader.uid, nextSuspend, reason);
      setReaders(prev =>
        prev.map(r =>
          r.uid === reader.uid
            ? {
                ...r,
                status: nextSuspend ? 'suspended' : 'active',
                ...(nextSuspend ? { suspensionReason: reason || 'Restricted by editorial moderation.' } : {})
              }
            : r
        )
      );
      onNotify?.(nextSuspend ? 'Reader account suspended.' : 'Reader account restored.');
    } catch (err) {
      reportActionError(err, 'Unable to update reader suspension state.');
    }
  };

  const handlePurgeReaderData = async (uid: string) => {
    setActionError('');
    try {
      const result = await purgeReaderFirestoreDataAdmin(uid);
      setReaders(prev => prev.filter(r => r.uid !== uid));
      onNotify?.(
        `Purged ${result.deletedDocs} Firestore reader document(s). Remove Firebase Auth account in Firebase Console if required.`
      );
    } catch (err) {
      reportActionError(err, 'Unable to purge reader Firestore data.');
    }
  };

  const handleDismissDeletionRequest = async (uid: string) => {
    setActionError('');
    try {
      await clearReaderDeletionRequestAdmin(uid);
      setReaders(prev =>
        prev.map(r =>
          r.uid === uid ? { ...r, deletionRequested: false, deletionRequestedAt: '' } : r
        )
      );
      onNotify?.('Reader deletion request dismissed.');
    } catch (err) {
      reportActionError(err, 'Unable to dismiss deletion request.');
    }
  };

  const handleUpdateSubscriberStatus = async (
    subscriberId: string,
    status: NewsletterStatus
  ) => {
    setActionError('');
    try {
      await updateNewsletterSubscriberStatusAdmin(subscriberId, status);
      setSubscribers(prev =>
        prev.map(s =>
          s.id === subscriberId ? { ...s, status, verified: status === 'verified' } : s
        )
      );
      onNotify?.(`Subscriber updated to ${status}.`);
    } catch (err) {
      reportActionError(err, 'Unable to update subscriber status.');
    }
  };

  const handleDeleteSubscriber = async (subscriberId: string) => {
    setActionError('');
    try {
      await deleteNewsletterSubscriberAdmin(subscriberId);
      setSubscribers(prev => prev.filter(s => s.id !== subscriberId));
      onNotify?.('Subscriber removed.');
    } catch (err) {
      reportActionError(err, 'Unable to remove subscriber.');
    }
  };

  const handleExportCsv = async () => {
    let csv = '';
    try {
      csv = await downloadSubscribersCsvFromServer();
    } catch {
      csv = buildSubscribersCsv(filteredSubscribers);
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eirvan-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Subscriber CSV exported.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setActionError('');
    try {
      const saved = await saveCommunitySettingsAdmin(settings);
      setSettings(saved);
      onNotify?.('Community moderation and newsletter policy saved.');
    } catch (err) {
      reportActionError(err, 'Unable to save community moderation policy.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-stone-500">Pending Comments</div>
          <div className="text-2xl font-serif font-bold text-amber-800 tabular-nums">
            {summary.pendingComments}
          </div>
          <div className="text-[11px] text-stone-500 font-mono">
            {summary.approvedComments} approved
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-stone-500">Open Reports</div>
          <div className="text-2xl font-serif font-bold text-rose-800 tabular-nums">
            {summary.openReports}
          </div>
          <div className="text-[11px] text-stone-500 font-mono">{reports.length} total flags</div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-stone-500">Reader Accounts</div>
          <div className="text-2xl font-serif font-bold text-stone-900 tabular-nums">
            {summary.totalReaders}
          </div>
          <div className="text-[11px] text-stone-500 font-mono">
            {summary.suspendedReaders} suspended · {summary.deletionRequests} delete req
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-stone-500">Newsletter</div>
          <div className="text-2xl font-serif font-bold text-blue-900 tabular-nums">
            {summary.verifiedSubscribers}
          </div>
          <div className="text-[11px] text-stone-500 font-mono">
            verified · {summary.pendingSubscribers} pending
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-center justify-center">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="w-full min-h-[42px] px-3 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Engagement Analytics Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase text-stone-500">
            <span>Top Discussed Articles</span>
            <span>
              {analytics.decidedCommentsCount > 0
                ? `${analytics.commentApprovalRatePct}% approved`
                : 'No decisions'}
            </span>
          </div>
          {analytics.topDiscussedArticles.length === 0 ? (
            <p className="text-xs text-stone-500">No article discussions yet.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {analytics.topDiscussedArticles.map(item => (
                <li key={item.articleId} className="flex items-center justify-between gap-2">
                  <span className="truncate text-stone-800 font-medium">{item.articleTitle}</span>
                  <span className="font-mono text-[11px] text-stone-500 shrink-0">
                    {item.approvedCount}a / {item.pendingCount}p
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
          <div className="text-[11px] font-mono uppercase text-stone-500">
            Active Subscribers by Source
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {analytics.newsletterBySource.map(item => (
              <div
                key={item.source}
                className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#FAF9F6] border border-stone-100"
              >
                <span className="capitalize text-stone-700">{item.source}</span>
                <span className="font-mono font-semibold text-stone-900 tabular-nums">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
          <div className="text-[11px] font-mono uppercase text-stone-500">
            Reader Preferred Topics
          </div>
          {analytics.topReaderTopics.length === 0 ? (
            <p className="text-xs text-stone-500">No reader topic preferences saved yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {analytics.topReaderTopics.map(item => (
                <span
                  key={item.topic}
                  className="px-2 py-1 rounded bg-[#FAF9F6] border border-stone-200 text-[11px] text-stone-800 font-medium"
                >
                  {item.topic} ({item.readerCount})
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {loadError}
        </div>
      )}

      {actionError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
        {(
          [
            { id: 'comments', label: `Comments Queue (${summary.pendingComments})`, icon: MessageSquare },
            { id: 'reports', label: `Reports (${summary.openReports})`, icon: Flag },
            { id: 'readers', label: `Readers (${summary.totalReaders})`, icon: Users },
            { id: 'newsletter', label: `Newsletter (${summary.totalSubscribers})`, icon: Mail },
            { id: 'settings', label: 'Engagement Settings', icon: Settings }
          ] as Array<{ id: SubTab; label: string; icon: React.ComponentType<any> }>
        ).map(tab => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 border cursor-pointer ${
                active
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: COMMENTS QUEUE */}
      {subTab === 'comments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['pending', 'approved', 'rejected', 'all'] as const).map(f => (
              <button
                key={f}
                type="button"
                onClick={() => setCommentFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                  commentFilter === f
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-stone-700 border-stone-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {filteredComments.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
              No comments match the selected filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredComments.map(c => (
                <div
                  key={c.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-stone-900">{c.authorDisplayName}</span>
                      <span className="font-mono text-[11px] text-stone-500">uid: {c.authorUid}</span>
                      <span>·</span>
                      <span className="text-stone-600">{c.articleTitle || c.articleSlug}</span>
                      {c.parentCommentId && (
                        <span className="px-2 py-0.5 rounded bg-stone-100 font-mono text-[11px]">
                          Reply
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase font-semibold ${
                        c.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-800'
                          : c.status === 'rejected'
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>

                  <p className="text-sm text-stone-800 whitespace-pre-line break-words bg-[#FAF9F6] p-3.5 rounded-lg border border-stone-100">
                    {c.body}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input
                      type="text"
                      maxLength={300}
                      value={moderationNotes[c.id] ?? c.moderationNote ?? ''}
                      onChange={e =>
                        setModerationNotes(prev => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Optional moderation note..."
                      className="flex-1 min-w-[220px] px-3 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded-lg text-xs"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleModerateComment(c.id, 'approved')}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModerateComment(c.id, 'rejected')}
                        className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="px-3 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: COMMENT REPORTS */}
      {subTab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
              No comment reports have been filed.
            </div>
          ) : (
            reports.map(r => {
              const linked = comments.find(c => c.id === r.commentId);
              return (
                <div
                  key={r.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono uppercase font-semibold text-rose-800">
                        {r.reason}
                      </span>
                      <span>·</span>
                      <span className="text-stone-600">
                        Comment ID: <code className="font-mono">{r.commentId}</code>
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-stone-100 font-mono text-[11px] uppercase">
                      {r.status}
                    </span>
                  </div>

                  {r.details && <p className="text-xs text-stone-700">Reporter note: {r.details}</p>}
                  {linked && (
                    <div className="p-3 rounded-lg bg-[#FAF9F6] border border-stone-200 text-xs text-stone-700">
                      <span className="font-semibold text-stone-900">
                        {linked.authorDisplayName}:
                      </span>{' '}
                      {linked.body}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r.id, 'resolved')}
                      className="px-3 py-1.5 bg-stone-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r.id, 'dismissed')}
                      className="px-3 py-1.5 border border-stone-200 text-stone-700 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Dismiss Flag
                    </button>
                    {linked && (
                      <button
                        type="button"
                        onClick={() => handleModerateComment(linked.id, 'rejected')}
                        className="px-3 py-1.5 bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Reject Linked Comment
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBTAB 3: READER ACCOUNTS */}
      {subTab === 'readers' && (
        <div className="space-y-3">
          {readers.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
              No reader profiles registered yet.
            </div>
          ) : (
            readers.map(reader => (
              <div
                key={reader.uid}
                className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif font-bold text-base text-stone-900">
                      {reader.displayName}
                    </span>
                    <span className="text-xs font-mono text-stone-500">{reader.email}</span>
                    {reader.emailVerified ? (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                        Verified
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                        Unverified
                      </span>
                    )}
                    {reader.status === 'suspended' && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-50 text-rose-800">
                        Suspended
                      </span>
                    )}
                    {reader.deletionRequested && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-semibold">
                        Deletion Requested
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500 font-mono">
                    UID: {reader.uid} · Topics: {reader.preferredCategories.join(', ') || 'None'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    maxLength={200}
                    value={suspensionReasons[reader.uid] ?? reader.suspensionReason ?? ''}
                    onChange={e =>
                      setSuspensionReasons(prev => ({ ...prev, [reader.uid]: e.target.value }))
                    }
                    placeholder="Suspension note..."
                    className="px-3 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleToggleReaderSuspension(reader)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      reader.status === 'suspended'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-rose-700 text-white'
                    }`}
                  >
                    {reader.status === 'suspended' ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Suspend</span>
                      </>
                    )}
                  </button>
                  {reader.deletionRequested && (
                    <>
                      <button
                        type="button"
                        onClick={() => handlePurgeReaderData(reader.uid)}
                        className="px-3 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Purge Firestore Data
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissDeletionRequest(reader.uid)}
                        className="px-3 py-1.5 border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Dismiss Request
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUBTAB 4: NEWSLETTER SUBSCRIBERS */}
      {subTab === 'newsletter' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'verified', 'pending', 'unsubscribed'] as const).map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSubscriberFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                    subscriberFilter === st
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-stone-700 border-stone-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Safe CSV</span>
            </button>
          </div>

          {filteredSubscribers.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
              No subscribers match this filter.
            </div>
          ) : (
            <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] text-stone-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Topics</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredSubscribers.map(sub => (
                    <tr key={sub.id}>
                      <td className="px-4 py-3 font-mono text-stone-900">{sub.email}</td>
                      <td className="px-4 py-3 font-mono uppercase">{sub.status}</td>
                      <td className="px-4 py-3">{sub.source}</td>
                      <td className="px-4 py-3 text-stone-600">
                        {sub.preferredTopics.join(', ') || 'All'}
                      </td>
                      <td className="px-4 py-3 flex items-center gap-2">
                        {sub.status !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSubscriberStatus(sub.id, 'verified')}
                            className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                          >
                            Verify
                          </button>
                        )}
                        {sub.status !== 'unsubscribed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSubscriberStatus(sub.id, 'unsubscribed')}
                            className="text-amber-700 font-semibold hover:underline cursor-pointer"
                          >
                            Unsubscribe
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSubscriber(sub.id)}
                          className="text-rose-700 font-semibold hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: COMMUNITY SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5 max-w-2xl"
        >
          <h2 className="text-lg font-serif font-bold text-stone-900">
            Community Moderation &amp; Newsletter Policy
          </h2>

          <label className="flex items-center gap-3 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.commentsEnabled}
              onChange={e => setSettings(prev => ({ ...prev, commentsEnabled: e.target.checked }))}
              className="h-4 w-4 accent-blue-900"
            />
            <span>Enable article comment submissions globally</span>
          </label>

          <label className="flex items-center gap-3 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.requireVerifiedEmailForComments}
              onChange={e =>
                setSettings(prev => ({
                  ...prev,
                  requireVerifiedEmailForComments: e.target.checked
                }))
              }
              className="h-4 w-4 accent-blue-900"
            />
            <span>Require Firebase email verification before posting comments</span>
          </label>

          <label className="flex items-center gap-3 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.allowReplies}
              onChange={e => setSettings(prev => ({ ...prev, allowReplies: e.target.checked }))}
              className="h-4 w-4 accent-blue-900"
            />
            <span>Allow 1-level nested replies on approved comments</span>
          </label>

          <label className="flex items-center gap-3 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.newsletterEnabled}
              onChange={e =>
                setSettings(prev => ({ ...prev, newsletterEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-blue-900"
            />
            <span>Enable newsletter signups on site surfaces</span>
          </label>

          <label className="flex items-center gap-3 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.smtpConfigured}
              onChange={e =>
                setSettings(prev => ({ ...prev, smtpConfigured: e.target.checked }))
              }
              className="h-4 w-4 accent-blue-900"
            />
            <span>Mark outbound SMTP / ESP dispatch active (leave unchecked if unconfigured)</span>
          </label>

          <div>
            <label htmlFor="comm-max-len" className="block text-xs font-semibold text-stone-700 mb-1">
              Maximum Comment Character Length (100 - 2000)
            </label>
            <input
              id="comm-max-len"
              type="number"
              min={100}
              max={2000}
              value={settings.maxCommentLength}
              onChange={e =>
                setSettings(prev => ({
                  ...prev,
                  maxCommentLength: Number(e.target.value) || 1500
                }))
              }
              className="w-40 px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg text-sm font-mono"
            />
          </div>

          <div>
            <label htmlFor="comm-consent-stmt" className="block text-xs font-semibold text-stone-700 mb-1">
              Newsletter Consent Disclosure Statement
            </label>
            <textarea
              id="comm-consent-stmt"
              rows={2}
              maxLength={300}
              value={settings.consentStatement}
              onChange={e =>
                setSettings(prev => ({ ...prev, consentStatement: e.target.value }))
              }
              className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[42px] px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {savingSettings ? 'Saving...' : 'Save Policy Settings'}
          </button>
        </form>
      )}
    </div>
  );
};
