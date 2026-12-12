export type ReaderStatus = 'active' | 'suspended';

export interface ReaderProfile {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  bio?: string;
  preferredCategories: string[];
  status: ReaderStatus;
  suspensionReason?: string;
  deletionRequested?: boolean;
  deletionRequestedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReaderBookmark {
  id: string;
  uid: string;
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  category: string;
  summary?: string;
  featuredImage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReaderReadingList {
  id: string;
  uid: string;
  title: string;
  description?: string;
  articleIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ReaderReadingHistoryEntry {
  id: string;
  uid: string;
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  category: string;
  viewCount: number;
  lastViewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export type CommentModerationStatus = 'pending' | 'approved' | 'rejected';

export interface ArticleComment {
  id: string;
  articleId: string;
  articleSlug?: string;
  articleTitle?: string;
  authorUid: string;
  authorDisplayName: string;
  body: string;
  parentCommentId?: string;
  status: CommentModerationStatus;
  moderationNote?: string;
  moderatedByUid?: string;
  moderatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CommentReportReason =
  | 'spam'
  | 'harassment'
  | 'misinformation'
  | 'off-topic'
  | 'other';

export type CommentReportStatus = 'open' | 'resolved' | 'dismissed';

export interface CommentReport {
  id: string;
  commentId: string;
  articleId: string;
  reporterUid: string;
  reason: CommentReportReason;
  details?: string;
  status: CommentReportStatus;
  resolvedByUid?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type NewsletterStatus = 'pending' | 'verified' | 'unsubscribed';

export type NewsletterSource = 'modal' | 'footer' | 'account' | 'article';

export interface NewsletterSubscriber {
  id: string;
  email: string;
  emailHash: string;
  status: NewsletterStatus;
  verified: boolean;
  consentGranted: boolean;
  consentStatement?: string;
  source: NewsletterSource;
  preferredTopics: string[];
  uid?: string;
  verificationTokenHash?: string;
  unsubscribeTokenHash?: string;
  confirmedAt?: string;
  unsubscribedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommunitySettings {
  id: 'global';
  commentsEnabled: boolean;
  requireVerifiedEmailForComments: boolean;
  allowReplies: boolean;
  maxCommentLength: number;
  newsletterEnabled: boolean;
  smtpConfigured: boolean;
  consentStatement: string;
  updatedAt: string;
}

export interface CommunityAdminSummary {
  totalReaders: number;
  activeReaders: number;
  suspendedReaders: number;
  deletionRequests: number;
  totalComments: number;
  pendingComments: number;
  approvedComments: number;
  rejectedComments: number;
  openReports: number;
  totalSubscribers: number;
  verifiedSubscribers: number;
  pendingSubscribers: number;
  unsubscribedCount: number;
}

export interface NewsletterActionResult {
  ok: boolean;
  status?: NewsletterStatus;
  subscriberId?: string;
  emailDelivered: boolean;
  smtpConfigured: boolean;
  message: string;
  error?: string;
  confirmUrl?: string;
  unsubscribeUrl?: string;
}
