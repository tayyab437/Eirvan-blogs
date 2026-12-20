import { getFirebaseAuth, getFirebaseDB, getReaderFirebaseDB } from './firebase-config';
import type {
  NewsletterActionResult,
  NewsletterSource,
  NewsletterStatus,
  NewsletterSubscriber
} from '../types/community';
import {
  DEFAULT_NEWSLETTER_CONSENT_STATEMENT
} from '../data/communityDefaults';
import {
  computeNewsletterSubscriberId,
  normalizePreferredCategories,
  sanitizePlainText,
  validateNewsletterEmail
} from '../utils/communitySecurity';

function getNewsletterEndpoint(): string {
  if (typeof window !== 'undefined' && import.meta.env.DEV) {
    return '/api/newsletter';
  }
  return '/api/newsletter.php';
}

function mapSubscriberDoc(id: string, data: Record<string, any>): NewsletterSubscriber {
  return {
    id,
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    emailHash: typeof data.emailHash === 'string' ? data.emailHash : id,
    status:
      data.status === 'verified' || data.status === 'unsubscribed'
        ? data.status
        : 'pending',
    verified: Boolean(data.verified),
    consentGranted: Boolean(data.consentGranted),
    ...(typeof data.consentStatement === 'string'
      ? { consentStatement: sanitizePlainText(data.consentStatement, 300) }
      : {}),
    source:
      data.source === 'footer' ||
      data.source === 'account' ||
      data.source === 'article'
        ? data.source
        : 'modal',
    preferredTopics: normalizePreferredCategories(data.preferredTopics),
    ...(typeof data.uid === 'string' && data.uid.trim() ? { uid: data.uid.trim() } : {}),
    ...(typeof data.confirmedAt === 'string' ? { confirmedAt: data.confirmedAt } : {}),
    ...(typeof data.unsubscribedAt === 'string' ? { unsubscribedAt: data.unsubscribedAt } : {}),
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
  };
}

export async function subscribeToNewsletter(params: {
  email: string;
  consentGranted: boolean;
  consentStatement?: string;
  source: NewsletterSource;
  preferredTopics?: string[];
  uid?: string;
  honeypot?: string;
}): Promise<NewsletterActionResult> {
  const emailCheck = validateNewsletterEmail(params.email);
  if (!emailCheck.valid) {
    return {
      ok: false,
      emailDelivered: false,
      smtpConfigured: false,
      message: emailCheck.reason || 'Please enter a valid email address.',
      error: emailCheck.reason || 'Invalid email address.'
    };
  }
  if (!params.consentGranted) {
    return {
      ok: false,
      emailDelivered: false,
      smtpConfigured: false,
      message: 'Explicit consent confirmation is required before subscribing.',
      error: 'Consent checkbox must be selected.'
    };
  }

  try {
    const res = await fetch(getNewsletterEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'subscribe',
        email: emailCheck.email,
        consentGranted: true,
        consentStatement: sanitizePlainText(
          params.consentStatement || DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
          300
        ),
        source: params.source,
        preferredTopics: normalizePreferredCategories(params.preferredTopics || []),
        ...(params.uid ? { uid: params.uid } : {}),
        ...(params.honeypot ? { honeypot: params.honeypot } : {})
      })
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        emailDelivered: false,
        smtpConfigured: Boolean(json?.smtpConfigured),
        message: String(json?.error || 'Unable to process newsletter subscription right now.'),
        error: String(json?.error || 'Subscription failed.')
      };
    }

    return {
      ok: true,
      status: (json.status as NewsletterStatus) || 'pending',
      subscriberId: String(json.subscriberId || emailCheck.emailHash),
      emailDelivered: Boolean(json.emailDelivered),
      smtpConfigured: Boolean(json.smtpConfigured),
      message: String(
        json.message ||
          'Subscription recorded cleanly. Outbound confirmation email delivery is not configured on this server yet.'
      ),
      ...(json.confirmUrl ? { confirmUrl: String(json.confirmUrl) } : {}),
      ...(json.unsubscribeUrl ? { unsubscribeUrl: String(json.unsubscribeUrl) } : {})
    };
  } catch {
    return {
      ok: false,
      emailDelivered: false,
      smtpConfigured: false,
      message: 'Network error communicating with the newsletter service.',
      error: 'Network error communicating with the newsletter service.'
    };
  }
}

export async function processNewsletterTokenAction(params: {
  action: 'confirm' | 'unsubscribe';
  id: string;
  token: string;
}): Promise<NewsletterActionResult> {
  try {
    const res = await fetch(getNewsletterEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        emailDelivered: false,
        smtpConfigured: Boolean(json?.smtpConfigured),
        message: String(json?.error || 'Invalid or expired confirmation link.'),
        error: String(json?.error || 'Token verification failed.')
      };
    }
    return {
      ok: true,
      status: json.status as NewsletterStatus,
      subscriberId: String(json.subscriberId || params.id),
      emailDelivered: Boolean(json.emailDelivered),
      smtpConfigured: Boolean(json.smtpConfigured),
      message: String(json.message || 'Newsletter preferences updated.')
    };
  } catch {
    return {
      ok: false,
      emailDelivered: false,
      smtpConfigured: false,
      message: 'Unable to verify newsletter token right now.',
      error: 'Network error.'
    };
  }
}

export async function fetchReaderNewsletterStatus(
  uid: string,
  email: string
): Promise<NewsletterSubscriber | null> {
  const emailCheck = validateNewsletterEmail(email);
  if (!uid || !emailCheck.valid) return null;
  try {
    const [db, { doc, getDoc }] = await Promise.all([
      getReaderFirebaseDB(),
      import('firebase/firestore')
    ]);
    const id = computeNewsletterSubscriberId(emailCheck.email);
    const snap = await getDoc(doc(db, 'newsletterSubscribers', id));
    if (!snap.exists()) return null;
    return mapSubscriberDoc(id, snap.data() || {});
  } catch {
    return null;
  }
}

export async function unsubscribeSignedInReaderNewsletter(
  email: string
): Promise<NewsletterSubscriber | null> {
  const emailCheck = validateNewsletterEmail(email);
  if (!emailCheck.valid) return null;
  const [db, { doc, getDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const id = computeNewsletterSubscriberId(emailCheck.email);
  const ref = doc(db, 'newsletterSubscribers', id);
  const nowIso = new Date().toISOString();
  await updateDoc(ref, {
    status: 'unsubscribed',
    verified: false,
    unsubscribedAt: nowIso,
    updatedAt: nowIso
  });
  const snap = await getDoc(ref);
  return snap.exists() ? mapSubscriberDoc(id, snap.data() || {}) : null;
}

// ==========================================
// Admin Newsletter Operations
// ==========================================

export async function fetchNewsletterSubscribersAdmin(): Promise<NewsletterSubscriber[]> {
  const [db, { collection, getDocs, orderBy, query, limit }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'newsletterSubscribers'), orderBy('createdAt', 'desc'), limit(500))
  );
  return snap.docs.map(d => mapSubscriberDoc(d.id, d.data() || {}));
}

export async function updateNewsletterSubscriberStatusAdmin(
  subscriberId: string,
  status: NewsletterStatus
): Promise<void> {
  const [db, { doc, updateDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'newsletterSubscribers', subscriberId), {
    status,
    verified: status === 'verified',
    ...(status === 'verified' ? { confirmedAt: nowIso } : {}),
    ...(status === 'unsubscribed' ? { unsubscribedAt: nowIso } : {}),
    updatedAt: nowIso
  });
}

export async function deleteNewsletterSubscriberAdmin(subscriberId: string): Promise<void> {
  const [db, { doc, deleteDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'newsletterSubscribers', subscriberId));
}

export async function downloadSubscribersCsvFromServer(): Promise<string> {
  const { auth } = await getFirebaseAuth();
  const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  if (!idToken) {
    throw new Error('Admin authentication token required for CSV export.');
  }
  const res = await fetch(`${getNewsletterEndpoint()}?action=export`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`
    }
  });
  if (!res.ok) {
    throw new Error('Unable to export subscribers CSV from server endpoint.');
  }
  return res.text();
}
