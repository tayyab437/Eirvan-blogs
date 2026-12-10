import { getFirebaseAuth, getFirebaseDB } from './firebase-config';
import type { User } from 'firebase/auth';
import { addDynamicAuthorizedReviewerEmail } from '../utils/editorialApproval';

export interface AdminUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string;
  isSuperAdmin?: boolean;
  verifiedInAdmins?: boolean;
  displayName?: string | null;
}

const ADMIN_EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function normalizeAdminEmail(email?: string | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function isValidAdminEmailFormat(email?: string | null): boolean {
  const normalized = normalizeAdminEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 254 &&
    !normalized.includes('..') &&
    ADMIN_EMAIL_REGEX.test(normalized)
  );
}

// Primary Super Administrator account (case-insensitive)
export const SUPER_ADMIN_EMAILS = [
  'ashfaqtayyab318@gmail.com'
];

// Authorized Administrator Allowlist (Matches firestore.rules)
export const AUTHORIZED_ADMIN_EMAILS = [
  'ashfaqtayyab318@gmail.com',
  'admin@eirvan.com',
  'admin@chroniclepulse.com'
];

/**
 * Validates whether an email belongs to the canonical Super Administrator account.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return SUPER_ADMIN_EMAILS.some(e => e.toLowerCase() === normalized);
}

/**
 * Validates whether an email is in the authorized administrator whitelist.
 */
export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return AUTHORIZED_ADMIN_EMAILS.some(e => e.toLowerCase() === normalized);
}

/**
 * Checks whether an authenticated user is an authorized administrator
 * by email whitelist, Firebase custom claims, or record in the Firestore /admins/{uid} collection.
 */
export async function verifyAdminStatus(user: User | null): Promise<AdminUser | null> {
  if (!user || !user.email || !user.emailVerified) {
    return null;
  }

  const superAdmin = isSuperAdminEmail(user.email);
  const normalizedEmail = normalizeAdminEmail(user.email);

  // 1. Firebase Auth custom admin claim (trusted identity token claim)
  try {
    if (typeof user.getIdTokenResult === 'function') {
      const tokenResult = await user.getIdTokenResult();
      if (tokenResult?.claims?.admin === true) {
        addDynamicAuthorizedReviewerEmail(normalizedEmail);
        return {
          uid: user.uid,
          email: user.email,
          emailVerified: true,
          role: superAdmin
            ? 'Super Administrator'
            : typeof tokenResult.claims.role === 'string'
              ? tokenResult.claims.role
              : 'Claim Administrator',
          isSuperAdmin: superAdmin,
          verifiedInAdmins: true,
          displayName: user.displayName || user.email.split('@')[0]
        };
      }
    }
  } catch (err) {
    console.warn('Admin claim check notice:', err);
  }

  // 2. Direct whitelist match
  if (isAuthorizedAdminEmail(user.email)) {
    addDynamicAuthorizedReviewerEmail(normalizedEmail);
    return {
      uid: user.uid,
      email: user.email,
      emailVerified: true,
      role: superAdmin ? 'Super Administrator' : 'Authorized Administrator',
      isSuperAdmin: superAdmin,
      verifiedInAdmins: superAdmin,
      displayName: user.displayName || user.email.split('@')[0]
    };
  }

  // 3. Database whitelist lookups: /adminEmails/{email} (invite-by-email) and /admins/{uid} (legacy UID)
  try {
    const [db, { doc, getDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);

    if (isValidAdminEmailFormat(normalizedEmail)) {
      const emailDoc = await getDoc(doc(db, 'adminEmails', normalizedEmail));
      if (emailDoc.exists()) {
        const emailData = emailDoc.data();
        const storedEmail = typeof emailData?.email === 'string' ? emailData.email.trim().toLowerCase() : '';
        if (storedEmail === normalizedEmail) {
          addDynamicAuthorizedReviewerEmail(normalizedEmail);
          const roleLabel =
            emailData?.role === 'editor' ? 'Editorial Reviewer' : 'Authorized Administrator';
          const customName =
            typeof emailData?.name === 'string' && emailData.name.trim()
              ? emailData.name.trim()
              : null;
          return {
            uid: user.uid,
            email: user.email,
            emailVerified: true,
            role: superAdmin ? 'Super Administrator' : roleLabel,
            isSuperAdmin: superAdmin,
            verifiedInAdmins: true,
            displayName: customName || user.displayName || user.email.split('@')[0]
          };
        }
      }
    }

    const adminDoc = await getDoc(doc(db, 'admins', user.uid));
    if (adminDoc.exists()) {
      const data = adminDoc.data();
      if (typeof data?.email === 'string' && data.email.trim().toLowerCase() !== normalizedEmail) {
        return null;
      }
      addDynamicAuthorizedReviewerEmail(normalizedEmail);
      const docRole = typeof data?.role === 'string' ? data.role : 'Verified Administrator';
      return {
        uid: user.uid,
        email: user.email,
        emailVerified: true,
        role: superAdmin ? 'Super Administrator' : docRole,
        isSuperAdmin: superAdmin || docRole === 'Super Administrator',
        verifiedInAdmins: true,
        displayName: user.displayName || user.email.split('@')[0]
      };
    }
  } catch (err) {
    console.warn('Admin status Firestore check notice:', err);
  }

  return null;
}

/**
 * Subscribes to real-time Firebase Auth state changes and validates administrator authorization.
 * Never trusts unverified localStorage tokens.
 */
export function subscribeAdminAuth(
  onStateChange: (admin: AdminUser | null, loading: boolean) => void
): () => void {
  let isMounted = true;
  let unsubscribeAuth: (() => void) | null = null;

  Promise.all([getFirebaseAuth(), import('firebase/auth')])
    .then(([{ auth }, { onAuthStateChanged }]) => {
      if (!isMounted) return;

      unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!isMounted) return;

        if (!firebaseUser) {
          localStorage.removeItem('cp_admin_auth');
          onStateChange(null, false);
          return;
        }

        const adminUser = await verifyAdminStatus(firebaseUser);
        if (!isMounted) return;

        if (adminUser) {
          // Cache basic profile for UI hints only; never as proof of authorization
          localStorage.setItem('cp_admin_auth', JSON.stringify({
            email: adminUser.email,
            uid: adminUser.uid,
            role: adminUser.role,
            isSuperAdmin: Boolean(adminUser.isSuperAdmin)
          }));
          onStateChange(adminUser, false);
        } else {
          // Authenticated as regular non-admin user; deny admin privileges
          localStorage.removeItem('cp_admin_auth');
          onStateChange(null, false);
        }
      });
    })
    .catch(() => {
      if (isMounted) onStateChange(null, false);
    });

  return () => {
    isMounted = false;
    if (unsubscribeAuth) unsubscribeAuth();
  };
}

/**
 * Clears authenticated session from Firebase Auth and removes any local storage residues.
 */
export async function logoutAdmin(): Promise<void> {
  localStorage.removeItem('cp_admin_auth');
  try {
    const [{ auth }, { signOut }] = await Promise.all([
      getFirebaseAuth(),
      import('firebase/auth')
    ]);
    await signOut(auth);
  } catch {
    // Session cleared locally
  }
}
