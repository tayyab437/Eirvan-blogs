import { getFirebaseAuth, getFirebaseDB } from './firebase-config';
import type { User } from 'firebase/auth';

export interface AdminUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string;
  isSuperAdmin?: boolean;
  displayName?: string | null;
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

  // 1. Firebase Auth custom admin claim (trusted identity token claim)
  try {
    if (typeof user.getIdTokenResult === 'function') {
      const tokenResult = await user.getIdTokenResult();
      if (tokenResult?.claims?.admin === true) {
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
          displayName: user.displayName || user.email.split('@')[0]
        };
      }
    }
  } catch (err) {
    console.warn('Admin claim check notice:', err);
  }

  // 2. Direct whitelist match
  if (isAuthorizedAdminEmail(user.email)) {
    return {
      uid: user.uid,
      email: user.email,
      emailVerified: true,
      role: superAdmin ? 'Super Administrator' : 'Authorized Administrator',
      isSuperAdmin: superAdmin,
      displayName: user.displayName || user.email.split('@')[0]
    };
  }

  // 3. Database whitelist lookup in /admins/{uid}
  try {
    const [db, { doc, getDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const adminDoc = await getDoc(doc(db, 'admins', user.uid));
    if (adminDoc.exists()) {
      const data = adminDoc.data();
      if (typeof data?.email === 'string' && data.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
        return null;
      }
      const docRole = typeof data?.role === 'string' ? data.role : 'Verified Administrator';
      return {
        uid: user.uid,
        email: user.email,
        emailVerified: true,
        role: superAdmin ? 'Super Administrator' : docRole,
        isSuperAdmin: superAdmin || docRole === 'Super Administrator',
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
