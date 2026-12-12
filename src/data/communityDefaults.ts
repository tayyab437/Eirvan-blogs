import type { CommunitySettings } from '../types/community';

export const DEFAULT_NEWSLETTER_CONSENT_STATEMENT =
  'I consent to receive EIRVAN editorial dispatch emails and understand I can unsubscribe or delete my preferences at any time.';

export const DEFAULT_COMMUNITY_SETTINGS: CommunitySettings = {
  id: 'global',
  commentsEnabled: true,
  requireVerifiedEmailForComments: true,
  allowReplies: true,
  maxCommentLength: 1500,
  newsletterEnabled: true,
  smtpConfigured: false,
  consentStatement: DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
  updatedAt: '2026-12-12T00:00:00Z'
};

export const READER_HISTORY_COOLDOWN_MS = 5 * 60 * 1000;
export const MAX_READING_LIST_ARTICLES = 25;
export const MAX_READING_LISTS_PER_READER = 12;
export const MAX_PREFERRED_CATEGORIES = 10;
