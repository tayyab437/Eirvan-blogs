import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Flag,
  MessageSquare,
  Reply,
  ShieldAlert,
  Trash2
} from 'lucide-react';
import type { Article } from '../../types/blog';
import type {
  ArticleComment,
  CommentReportReason,
  CommunitySettings
} from '../../types/community';
import { DEFAULT_COMMUNITY_SETTINGS } from '../../data/communityDefaults';
import { canSubmitReplyToComment } from '../../utils/communitySecurity';
import {
  deleteOwnComment,
  fetchApprovedCommentsForArticle,
  fetchCommunitySettings,
  fetchMyCommentsForArticle,
  submitArticleComment,
  submitCommentReport
} from '../../services/comments-service';
import {
  refreshReaderVerificationStatus,
  resendReaderVerificationEmail,
  type ReaderSessionState
} from '../../services/reader-auth-service';

interface ArticleCommentsSectionProps {
  article: Article;
  readerSession: ReaderSessionState | null;
  onSessionRefresh: (next: ReaderSessionState | null) => void;
  onNavigate: (url: string) => void;
}

export const ArticleCommentsSection: React.FC<ArticleCommentsSectionProps> = ({
  article,
  readerSession,
  onSessionRefresh,
  onNavigate
}) => {
  const [settings, setSettings] = useState<CommunitySettings>(DEFAULT_COMMUNITY_SETTINGS);
  const [approvedComments, setApprovedComments] = useState<ArticleComment[]>([]);
  const [myComments, setMyComments] = useState<ArticleComment[]>([]);
  const [loading, setLoading] = useState(true);

  const [commentBody, setCommentBody] = useState('');
  const [replyTarget, setReplyTarget] = useState<ArticleComment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [reportingCommentId, setReportingCommentId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<CommentReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchCommunitySettings(),
      fetchApprovedCommentsForArticle(article.id)
    ])
      .then(([cfg, approved]) => {
        if (!active) return;
        setSettings(cfg);
        setApprovedComments(approved);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [article.id]);

  useEffect(() => {
    if (!readerSession) {
      setMyComments([]);
      return;
    }
    let active = true;
    fetchMyCommentsForArticle(readerSession.user.uid, article.id).then(rows => {
      if (active) setMyComments(rows);
    });
    return () => {
      active = false;
    };
  }, [readerSession, article.id]);

  const groupedThreads = useMemo(() => {
    const topLevel: ArticleComment[] = [];
    const repliesByParent = new Map<string, ArticleComment[]>();

    for (const c of approvedComments) {
      if (c.parentCommentId) {
        const list = repliesByParent.get(c.parentCommentId) || [];
        list.push(c);
        repliesByParent.set(c.parentCommentId, list);
      } else {
        topLevel.push(c);
      }
    }
    return { topLevel, repliesByParent };
  }, [approvedComments]);

  const unapprovedOwnComments = useMemo(
    () => myComments.filter(c => c.status !== 'approved'),
    [myComments]
  );

  const canCommentVerified =
    !settings.requireVerifiedEmailForComments || Boolean(readerSession?.profile.emailVerified);
  const isSuspended = readerSession?.profile.status === 'suspended';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerSession) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await submitArticleComment({
        articleId: article.id,
        articleSlug: article.slug,
        articleTitle: article.title,
        authorUid: readerSession.user.uid,
        authorDisplayName: readerSession.profile.displayName,
        body: commentBody,
        parentCommentId: replyTarget?.id,
        parentComment: replyTarget,
        settings
      });
      setMyComments(prev => [created, ...prev]);
      setCommentBody('');
      setReplyTarget(null);
      setFeedback({
        type: 'success',
        text: 'Comment submitted for editorial moderation. It is visible to you now and will appear publicly once approved.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to submit comment.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOwn = async (commentId: string) => {
    setFeedback(null);
    try {
      await deleteOwnComment(commentId);
      setMyComments(prev => prev.filter(c => c.id !== commentId));
      setApprovedComments(prev => prev.filter(c => c.id !== commentId));
      setFeedback({
        type: 'success',
        text: 'Comment deleted.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to delete comment right now.'
      });
    }
  };

  const handleSubmitReport = async (commentId: string) => {
    if (!readerSession) return;
    setReportBusy(true);
    try {
      await submitCommentReport({
        commentId,
        articleId: article.id,
        reporterUid: readerSession.user.uid,
        reason: reportReason,
        details: reportDetails
      });
      setReportingCommentId(null);
      setReportDetails('');
      setFeedback({
        type: 'success',
        text: 'Report submitted to EIRVAN moderation queue.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to submit report right now.'
      });
    } finally {
      setReportBusy(false);
    }
  };

  const handleResendVerify = async () => {
    try {
      await resendReaderVerificationEmail();
      setFeedback({
        type: 'success',
        text: 'Verification email sent. Confirm via your inbox, then click Refresh Status.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Could not dispatch verification email.'
      });
    }
  };

  const handleRefreshVerify = async () => {
    if (!readerSession) return;
    setFeedback(null);
    try {
      const updated = await refreshReaderVerificationStatus();
      if (updated) {
        onSessionRefresh({ user: readerSession.user, profile: updated });
        setFeedback({
          type: updated.emailVerified ? 'success' : 'error',
          text: updated.emailVerified
            ? 'Email verification confirmed. You can now submit comments.'
            : 'Email is still awaiting verification. Open the link in your inbox, then refresh again.'
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Could not refresh email verification status.'
      });
    }
  };

  const renderSingleComment = (comment: ArticleComment, isReply = false) => {
    const isMine = readerSession?.user.uid === comment.authorUid;
    const replyCheck = canSubmitReplyToComment(comment, settings.allowReplies);

    return (
      <div
        key={comment.id}
        className={`rounded-xl border border-stone-200 bg-white p-4 space-y-2 ${
          isReply ? 'ml-6 sm:ml-10 bg-[#FAF9F6]' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-stone-900">{comment.authorDisplayName}</span>
            <span className="text-stone-400">•</span>
            <time className="text-stone-500">
              {new Date(comment.createdAt).toLocaleDateString()}
            </time>
          </div>
          <div className="flex items-center gap-3">
            {!isReply && readerSession && replyCheck.allowed && !isSuspended && canCommentVerified && (
              <button
                type="button"
                onClick={() => setReplyTarget(comment)}
                className="inline-flex items-center gap-1 text-stone-600 hover:text-blue-900 font-semibold"
              >
                <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                Reply
              </button>
            )}
            {isMine && (
              <button
                type="button"
                onClick={() => handleDeleteOwn(comment.id)}
                className="inline-flex items-center gap-1 text-stone-500 hover:text-rose-700 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
            {readerSession && !isMine && readerSession.profile.emailVerified && (
              <button
                type="button"
                onClick={() =>
                  setReportingCommentId(prev => (prev === comment.id ? null : comment.id))
                }
                className="inline-flex items-center gap-1 text-stone-500 hover:text-amber-800 font-semibold"
              >
                <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                Report
              </button>
            )}
          </div>
        </div>

        <p className="text-sm text-stone-800 leading-relaxed whitespace-pre-line break-words">
          {comment.body}
        </p>

        {reportingCommentId === comment.id && (
          <div className="pt-2 mt-2 border-t border-stone-200 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportReason}
                onChange={e => setReportReason(e.target.value as CommentReportReason)}
                className="px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
              >
                <option value="spam">Spam / Self-Promotion</option>
                <option value="harassment">Harassment</option>
                <option value="misinformation">Unsubstantiated Claim</option>
                <option value="off-topic">Off-Topic</option>
                <option value="other">Other</option>
              </select>
              <input
                type="text"
                maxLength={300}
                value={reportDetails}
                onChange={e => setReportDetails(e.target.value)}
                placeholder="Optional note for moderators…"
                className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg"
              />
              <button
                type="button"
                disabled={reportBusy}
                onClick={() => handleSubmitReport(comment.id)}
                className="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold"
              >
                {reportBusy ? 'Sending…' : 'Send Report'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      id="article-discussion"
      aria-label="Reader discussion"
      className="mt-12 pt-10 border-t border-stone-200 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-blue-900" aria-hidden="true" />
          <h2 className="text-2xl font-serif font-bold text-stone-900">
            Reader Discussion ({approvedComments.length})
          </h2>
        </div>
        <span className="text-xs text-stone-500">
          Plain-text commentary • Moderated before public publication
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Composer / Eligibility Gates */}
      {!settings.commentsEnabled ? (
        <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 text-xs text-stone-600">
          Article discussions are currently paused by editorial settings.
        </div>
      ) : !readerSession ? (
        <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-stone-700">
            Sign in with a verified EIRVAN reader account to join the discussion or reply to peers.
          </p>
          <a
            href="/account"
            onClick={e => {
              e.preventDefault();
              onNavigate('/account');
            }}
            className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold transition-colors"
          >
            Sign In / Join Readers
          </a>
        </div>
      ) : isSuspended ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Commenting is disabled for your account:{' '}
            {readerSession.profile.suspensionReason || 'Suspended by editorial moderation.'}
          </span>
        </div>
      ) : !canCommentVerified ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Verified Email Required to Comment</span>
          </div>
          <p>
            Please verify <strong>{readerSession.profile.email}</strong> before posting commentary.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleResendVerify}
              className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-semibold"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={handleRefreshVerify}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold"
            >
              Refresh Status
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
        >
          {replyTarget && (
            <div className="rounded-lg bg-[#FAF9F6] border border-stone-200 px-3 py-2 flex items-center justify-between text-xs text-stone-700">
              <span>
                Replying to <strong>{replyTarget.authorDisplayName}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="font-semibold text-stone-500 hover:text-stone-900"
              >
                Cancel Reply
              </button>
            </div>
          )}

          <textarea
            rows={4}
            required
            minLength={3}
            maxLength={settings.maxCommentLength}
            value={commentBody}
            onChange={e => setCommentBody(e.target.value)}
            placeholder="Share a constructive analytical perspective (plain text only)…"
            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-stone-500">
              Posting as <strong>{readerSession.profile.displayName}</strong> •{' '}
              {commentBody.length}/{settings.maxCommentLength} chars
            </span>
            <button
              type="submit"
              disabled={submitting || commentBody.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-stone-900 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : replyTarget ? 'Submit Reply' : 'Submit Comment'}
            </button>
          </div>
        </form>
      )}

      {/* Signed-in reader's own pending/rejected submissions */}
      {unapprovedOwnComments.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-semibold">
            Your Pending / Moderated Submissions
          </h3>
          {unapprovedOwnComments.map(c => (
            <div
              key={c.id}
              className="rounded-xl border border-dashed border-stone-300 bg-[#FAF9F6] p-4 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider text-amber-800">
                  {c.status === 'pending' ? 'Pending Moderation' : 'Not Approved'}
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteOwn(c.id)}
                  className="text-stone-500 hover:text-rose-700 font-semibold"
                >
                  Withdraw
                </button>
              </div>
              <p className="text-sm text-stone-800 whitespace-pre-line">{c.body}</p>
              {c.moderationNote && (
                <p className="text-[11px] text-stone-500">Moderator note: {c.moderationNote}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Approved Public Thread List */}
      {loading ? (
        <p className="text-xs text-stone-500">Loading approved discussion…</p>
      ) : groupedThreads.topLevel.length === 0 ? (
        <p className="text-sm text-stone-500">
          No approved public commentary on this dispatch yet.
        </p>
      ) : (
        <div className="space-y-4">
          {groupedThreads.topLevel.map(parent => {
            const replies = groupedThreads.repliesByParent.get(parent.id) || [];
            return (
              <div key={parent.id} className="space-y-2.5">
                {renderSingleComment(parent, false)}
                {replies.map(r => renderSingleComment(r, true))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
