import { getFirebaseAuth, getFirebaseDB } from './firebase-config';
import type { User } from 'firebase/auth';
import type { AdminAccessStatus, ArticleStatus, CanonicalAdminRole } from '../types/blog';
import { addDynamicAuthorizedReviewerEmail } from '../utils/editorialApproval';

export interface AdminUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string;
  canonicalRole: CanonicalAdminRole;
  canPublish: boolean;
  canManageMedia: boolean;
  canUploadMedia?: boolean;
  accessStatus: AdminAccessStatus;
  uidBound?: boolean;
  isSuperAdmin?: boolean;
  verifiedInAdmins?: boolean;
  displayName?: string | null;
}

export type AdminVerificationDenialReason =
  | 'unauthenticated'
  | 'unverified_email'
  | 'revoked'
  | 'uid_mismatch'
  | 'unauthorized';

export interface AdminVerificationResult {
  admin: AdminUser | null;
  denialReason?: AdminVerificationDenialReason;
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

export function normalizeCanonicalAdminRole(
  role?: string | null,
  email?: string | null
): CanonicalAdminRole {
  if (isSuperAdminEmail(email)) {
    return 'super_admin';
  }
  const normalizedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
  if (normalizedRole === 'admin_editor' || normalizedRole === 'admin editor') {
    return 'admin_editor';
  }
  if (normalizedRole === 'editor' || normalizedRole === 'editorial reviewer') {
    return 'editor';
  }
  return 'admin';
}

export function canManageAdmins(user?: AdminUser | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.accessStatus === 'active' &&
      user.canonicalRole === 'super_admin' &&
      isSuperAdminEmail(user.email)
  );
}

export function canPublishArticles(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return (
    user.canonicalRole === 'super_admin' ||
    user.canonicalRole === 'admin' ||
    user.canonicalRole === 'admin_editor' ||
    (user.canonicalRole === 'editor' && user.canPublish === true)
  );
}

export function canDeletePublishedArticles(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return user.canonicalRole === 'super_admin' || user.canonicalRole === 'admin';
}

export function canDeleteArticle(
  user?: AdminUser | null,
  status?: ArticleStatus | null
): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  if (user.canonicalRole === 'super_admin' || user.canonicalRole === 'admin') {
    return true;
  }
  return !status || !['approved', 'scheduled', 'published'].includes(status);
}

export function canDeleteCategoriesAndAuthors(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return user.canonicalRole === 'super_admin' || user.canonicalRole === 'admin';
}

export function canManageMedia(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return (
    user.canonicalRole === 'super_admin' ||
    user.canonicalRole === 'admin' ||
    user.canonicalRole === 'admin_editor' ||
    (user.canonicalRole === 'editor' && user.canManageMedia === true)
  );
}

export function canUploadMedia(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return (
    canManageMedia(user) ||
    (user.canonicalRole === 'editor' && user.canUploadMedia === true)
  );
}

export function canDeleteMedia(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return user.canonicalRole === 'super_admin' || user.canonicalRole === 'admin';
}

export function canAccessMonetization(user?: AdminUser | null): boolean {
  if (!user || !user.emailVerified || user.accessStatus !== 'active') {
    return false;
  }
  return user.canonicalRole === 'super_admin' || user.canonicalRole === 'admin';
}

export function canModerateCommunity(user?: AdminUser | null): boolean {
  return canAccessMonetization(user);
}

export function canAccessAnalytics(user?: AdminUser | null): boolean {
  return canAccessMonetization(user);
}

export function canAccessTechnicalSeo(user?: AdminUser | null): boolean {
  return canAccessMonetization(user);
}

function buildVerifiedAdminUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  roleLabel: string;
  canonicalRole: CanonicalAdminRole;
  canPublish: boolean;
  canManageMedia: boolean;
  canUploadMedia?: boolean;
  uidBound?: boolean;
  verifiedInAdmins?: boolean;
}): AdminUser {
  const canUpload = params.canManageMedia || Boolean(params.canUploadMedia);
  return {
    uid: params.uid,
    email: params.email,
    emailVerified: true,
    role: params.roleLabel,
    canonicalRole: params.canonicalRole,
    canPublish: params.canPublish,
    canManageMedia: params.canManageMedia,
    canUploadMedia: canUpload,
    accessStatus: 'active',
    uidBound: params.uidBound,
    isSuperAdmin: params.canonicalRole === 'super_admin',
    verifiedInAdmins: params.verifiedInAdmins,
    displayName: params.displayName || params.email.split('@')[0]
  };
}

export interface AdminVerificationOptions {
  allowSessionCache?: boolean;
}

export interface AdminVerificationFirestoreAdapter {
  db: unknown;
  doc: (db: any, ...pathSegments: string[]) => any;
  getDoc: (ref: any) => Promise<any>;
  setDoc: (ref: any, data: any, options?: any) => Promise<void>;
}

const ADMIN_VERIFY_CACHE_TTL_MS = 30_000;
const adminVerificationCache = new Map<
  string,
  { result: AdminVerificationResult; expiresAt: number }
>();
const inflightAdminVerification = new Map<string, Promise<AdminVerificationResult>>();

function getAdminVerificationCacheKey(user: User): string {
  const email = normalizeAdminEmail(user.email);
  return `${user.uid}:${email}:${user.emailVerified ? 1 : 0}`;
}

export function invalidateAdminVerificationCache(uidOrEmail?: string): void {
  if (!uidOrEmail) {
    adminVerificationCache.clear();
    inflightAdminVerification.clear();
    return;
  }
  const needle = uidOrEmail.trim().toLowerCase();
  for (const key of adminVerificationCache.keys()) {
    if (key.toLowerCase().includes(needle)) {
      adminVerificationCache.delete(key);
    }
  }
  for (const key of inflightAdminVerification.keys()) {
    if (key.toLowerCase().includes(needle)) {
      inflightAdminVerification.delete(key);
    }
  }
}

/**
 * Checks whether an authenticated user is an authorized administrator with denial diagnostics.
 * Enforces verified email, immutable UID binding, revocation checks, and canonical roles.
 * Independent Firestore identity lookups execute in parallel while preserving strict precedence.
 */
export async function verifyAdminStatusDetailedWithAdapter(
  user: User | null,
  options: AdminVerificationOptions = {},
  adapterLoader?: () => Promise<AdminVerificationFirestoreAdapter>
): Promise<AdminVerificationResult> {
  if (!user || !user.email) {
    return { admin: null, denialReason: 'unauthenticated' };
  }
  if (!user.emailVerified) {
    return { admin: null, denialReason: 'unverified_email' };
  }
  const verifiedEmail = user.email;

  const cacheKey = getAdminVerificationCacheKey(user);
  if (options.allowSessionCache) {
    const cached = adminVerificationCache.get(cacheKey);
    if (cached && cached.result.admin && Date.now() < cached.expiresAt) {
      return cached.result;
    }
    if (cached) {
      adminVerificationCache.delete(cacheKey);
    }
  }

  const inflightKey = `${cacheKey}:${options.allowSessionCache ? 'cached' : 'fresh'}`;
  if (!adapterLoader) {
    const pending = inflightAdminVerification.get(inflightKey);
    if (pending) {
      return pending;
    }
  }

  const runVerification = async (): Promise<AdminVerificationResult> => {
    const normalizedEmail = normalizeAdminEmail(verifiedEmail);
    const superAdmin = isSuperAdminEmail(normalizedEmail);

    // 1. Firestore UID-bound & invite records check (runs BEFORE fallback claims/allowlists so revocation always wins)
    try {
      const adapter: AdminVerificationFirestoreAdapter = adapterLoader
        ? await adapterLoader()
        : await Promise.all([getFirebaseDB(), import('firebase/firestore')]).then(
            ([db, { doc, getDoc, setDoc }]) => ({
              db,
              doc,
              getDoc,
              setDoc
            })
          );

      const { db, doc, getDoc, setDoc } = adapter;
      const adminUserRef = doc(db, 'adminUsers', user.uid);
      const hasValidEmail = isValidAdminEmailFormat(normalizedEmail);
      const emailRef = hasValidEmail ? doc(db, 'adminEmails', normalizedEmail) : null;
      const legacyAdminRef = doc(db, 'admins', user.uid);

      // Issue independent identity reads in parallel (~1 RTT instead of 3 sequential RTTs),
      // while checking settled results strictly in canonical precedence order.
      const [adminUserSettled, emailSettled, legacyAdminSettled] = await Promise.allSettled([
        getDoc(adminUserRef),
        emailRef ? getDoc(emailRef) : Promise.resolve(null),
        getDoc(legacyAdminRef)
      ]);

      if (adminUserSettled.status === 'rejected') {
        throw adminUserSettled.reason;
      }

      const adminUserSnap = adminUserSettled.value;
      const adminUserData = adminUserSnap.exists() ? adminUserSnap.data() : null;

      if (!superAdmin && adminUserData) {
        const boundStatus = typeof adminUserData.status === 'string' ? adminUserData.status.trim().toLowerCase() : 'active';
        if (boundStatus === 'revoked') {
          return { admin: null, denialReason: 'revoked' };
        }
        if (boundStatus !== 'active') {
          return { admin: null, denialReason: 'unauthorized' };
        }
        if (typeof adminUserData.uid === 'string' && adminUserData.uid !== user.uid) {
          return { admin: null, denialReason: 'uid_mismatch' };
        }
        if (
          typeof adminUserData.email === 'string' &&
          normalizeAdminEmail(adminUserData.email) !== normalizedEmail
        ) {
          return { admin: null, denialReason: 'uid_mismatch' };
        }
      }

      let emailDocData: Record<string, unknown> | null = null;
      if (emailRef) {
        if (emailSettled.status === 'rejected') {
          throw emailSettled.reason;
        }
        const emailSnap = emailSettled.value;
        if (emailSnap && emailSnap.exists()) {
          emailDocData = emailSnap.data() as Record<string, unknown>;
          const storedEmail = normalizeAdminEmail(
            typeof emailDocData.email === 'string' ? emailDocData.email : ''
          );
          if (storedEmail !== normalizedEmail) {
            return { admin: null, denialReason: 'unauthorized' };
          }
          const emailStatus =
            typeof emailDocData.status === 'string' ? emailDocData.status.trim().toLowerCase() : 'active';
          if (!superAdmin && emailStatus === 'revoked') {
            return { admin: null, denialReason: 'revoked' };
          }
          if (!superAdmin && emailStatus !== 'active' && emailStatus !== 'invited') {
            return { admin: null, denialReason: 'unauthorized' };
          }
          const boundUid = typeof emailDocData.uid === 'string' ? emailDocData.uid.trim() : '';
          if (!superAdmin && boundUid && boundUid !== user.uid) {
            return { admin: null, denialReason: 'uid_mismatch' };
          }

          const canonicalRole = normalizeCanonicalAdminRole(
            typeof emailDocData.role === 'string' ? emailDocData.role : 'admin',
            normalizedEmail
          );
          const canPublish =
            canonicalRole === 'super_admin' ||
            canonicalRole === 'admin' ||
            canonicalRole === 'admin_editor' ||
            emailDocData.canPublish === true;
          const canManageMediaFlag =
            canonicalRole !== 'editor' ||
            emailDocData.canManageMedia === true ||
            Boolean(adminUserData && adminUserData.canManageMedia === true);
          const canUploadMediaFlag =
            canManageMediaFlag ||
            emailDocData.canUploadMedia === true ||
            Boolean(adminUserData && adminUserData.canUploadMedia === true);
          const customName =
            typeof emailDocData.name === 'string' && emailDocData.name.trim()
              ? emailDocData.name.trim()
              : null;
          const resolvedName = customName || user.displayName || verifiedEmail.split('@')[0];

          // Bind UID and provision /adminUsers/{uid} + /editorialReviewers/{uid} on first verified login
          if (!boundUid || emailStatus === 'invited' || !adminUserData) {
            const nowIso = new Date().toISOString();
            try {
              const writes: Promise<void>[] = [];
              if (!boundUid || emailStatus === 'invited') {
                writes.push(
                  setDoc(
                    emailRef,
                    {
                      uid: user.uid,
                      status: 'active',
                      activatedAt: emailDocData.activatedAt || nowIso,
                      updatedAt: nowIso
                    },
                    { merge: true }
                  )
                );
              }
              writes.push(
                setDoc(
                  adminUserRef,
                  {
                    uid: user.uid,
                    email: normalizedEmail,
                    role: canonicalRole,
                    status: 'active',
                    canPublish,
                    ...(typeof emailDocData.canManageMedia === 'boolean'
                      ? { canManageMedia: emailDocData.canManageMedia }
                      : {}),
                    ...(typeof emailDocData.canUploadMedia === 'boolean'
                      ? { canUploadMedia: emailDocData.canUploadMedia }
                      : {}),
                    ...(customName ? { name: customName } : {}),
                    addedByUid:
                      typeof emailDocData.addedByUid === 'string' && emailDocData.addedByUid
                        ? emailDocData.addedByUid
                        : user.uid,
                    addedByEmail:
                      typeof emailDocData.addedByEmail === 'string' && emailDocData.addedByEmail
                        ? emailDocData.addedByEmail
                        : normalizedEmail,
                    activatedAt: emailDocData.activatedAt || nowIso,
                    createdAt:
                      typeof emailDocData.createdAt === 'string' && emailDocData.createdAt
                        ? emailDocData.createdAt
                        : nowIso,
                    updatedAt: nowIso
                  },
                  { merge: true }
                ),
                setDoc(
                  doc(db, 'editorialReviewers', user.uid),
                  {
                    uid: user.uid,
                    email: normalizedEmail,
                    name: resolvedName,
                    role: canonicalRole,
                    canPublish,
                    status: 'active',
                    updatedAt: nowIso
                  },
                  { merge: true }
                )
              );
              await Promise.all(writes);
            } catch (activationErr) {
              console.warn('Admin UID activation sync notice:', activationErr);
            }
          }

          if (canPublish) {
            addDynamicAuthorizedReviewerEmail(normalizedEmail);
          }
          return {
            admin: buildVerifiedAdminUser({
              uid: user.uid,
              email: verifiedEmail,
              displayName: resolvedName,
              roleLabel:
                canonicalRole === 'super_admin'
                  ? 'Super Administrator'
                  : canonicalRole === 'admin_editor'
                    ? 'Admin Editor'
                    : canonicalRole === 'editor'
                      ? 'Editorial Reviewer'
                      : 'Authorized Administrator',
              canonicalRole,
              canPublish,
              canManageMedia: canManageMediaFlag,
              canUploadMedia: canUploadMediaFlag,
              uidBound: true,
              verifiedInAdmins: true
            })
          };
        }
      }

      if (adminUserData) {
        const canonicalRole = normalizeCanonicalAdminRole(
          typeof adminUserData.role === 'string' ? adminUserData.role : 'admin',
          normalizedEmail
        );
        const canPublish =
          canonicalRole === 'super_admin' ||
          canonicalRole === 'admin' ||
          canonicalRole === 'admin_editor' ||
          adminUserData.canPublish === true;
        const canManageMediaFlag =
          canonicalRole !== 'editor' ||
          adminUserData.canManageMedia === true;
        const canUploadMediaFlag =
          canManageMediaFlag ||
          adminUserData.canUploadMedia === true;
        const customName =
          typeof adminUserData.name === 'string' && adminUserData.name.trim()
            ? adminUserData.name.trim()
            : null;
        if (canPublish) {
          addDynamicAuthorizedReviewerEmail(normalizedEmail);
        }
        return {
          admin: buildVerifiedAdminUser({
            uid: user.uid,
            email: verifiedEmail,
            displayName: customName || user.displayName,
            roleLabel:
              canonicalRole === 'super_admin'
                ? 'Super Administrator'
                : canonicalRole === 'admin_editor'
                  ? 'Admin Editor'
                  : canonicalRole === 'editor'
                    ? 'Editorial Reviewer'
                    : 'Authorized Administrator',
            canonicalRole,
            canPublish,
            canManageMedia: canManageMediaFlag,
            canUploadMedia: canUploadMediaFlag,
            uidBound: true,
            verifiedInAdmins: true
          })
        };
      }

      if (legacyAdminSettled.status === 'rejected') {
        throw legacyAdminSettled.reason;
      }
      const legacyAdminSnap = legacyAdminSettled.value;
      if (legacyAdminSnap.exists()) {
        const data = legacyAdminSnap.data();
        const legacyStatus = typeof data?.status === 'string' ? data.status.trim().toLowerCase() : 'active';
        if (!superAdmin && legacyStatus !== 'active') {
          return { admin: null, denialReason: legacyStatus === 'revoked' ? 'revoked' : 'unauthorized' };
        }
        if (
          typeof data?.email === 'string' &&
          normalizeAdminEmail(data.email) !== normalizedEmail
        ) {
          return { admin: null, denialReason: 'uid_mismatch' };
        }
        const docRole = typeof data?.role === 'string' ? data.role : 'Verified Administrator';
        const canonicalRole = normalizeCanonicalAdminRole(docRole, normalizedEmail);
        const canPublish = canonicalRole !== 'editor' || data?.canPublish === true;
        const canManageMediaFlag =
          canonicalRole !== 'editor' ||
          data?.canManageMedia === true;
        const canUploadMediaFlag =
          canManageMediaFlag ||
          data?.canUploadMedia === true;
        if (canPublish) {
          addDynamicAuthorizedReviewerEmail(normalizedEmail);
        }
        return {
          admin: buildVerifiedAdminUser({
            uid: user.uid,
            email: verifiedEmail,
            displayName: user.displayName,
            roleLabel: superAdmin ? 'Super Administrator' : docRole,
            canonicalRole,
            canPublish,
            canManageMedia: canManageMediaFlag,
            canUploadMedia: canUploadMediaFlag,
            uidBound: true,
            verifiedInAdmins: true
          })
        };
      }
    } catch (err) {
      console.warn('Admin status Firestore check notice:', err);
      if (!superAdmin) {
        return { admin: null, denialReason: 'unauthorized' };
      }
    }

    // 2. Firebase Auth custom admin claim (trusted identity token claim)
    try {
      if (typeof user.getIdTokenResult === 'function') {
        const tokenResult = await user.getIdTokenResult();
        if (tokenResult?.claims?.admin === true) {
          const claimRole = typeof tokenResult.claims.role === 'string' ? tokenResult.claims.role : '';
          const canonicalRole = normalizeCanonicalAdminRole(claimRole, normalizedEmail);
          const canPublish = canonicalRole !== 'editor' || tokenResult.claims.canPublish === true;
          const canManageMediaFlag =
            canonicalRole !== 'editor' ||
            tokenResult.claims.canManageMedia === true;
          const canUploadMediaFlag =
            canManageMediaFlag ||
            tokenResult.claims.canUploadMedia === true;
          if (canPublish) {
            addDynamicAuthorizedReviewerEmail(normalizedEmail);
          }
          return {
            admin: buildVerifiedAdminUser({
              uid: user.uid,
              email: verifiedEmail,
              displayName: user.displayName,
              roleLabel: superAdmin
                ? 'Super Administrator'
                : claimRole || 'Claim Administrator',
              canonicalRole,
              canPublish,
              canManageMedia: canManageMediaFlag,
              canUploadMedia: canUploadMediaFlag,
              uidBound: true,
              verifiedInAdmins: true
            })
          };
        }
      }
    } catch (err) {
      console.warn('Admin claim check notice:', err);
    }

    // 3. Static allowlist match (Super Admin and configured canonical administrators)
    if (isAuthorizedAdminEmail(verifiedEmail)) {
      const canonicalRole: CanonicalAdminRole = superAdmin ? 'super_admin' : 'admin';
      addDynamicAuthorizedReviewerEmail(normalizedEmail);
      return {
        admin: buildVerifiedAdminUser({
          uid: user.uid,
          email: verifiedEmail,
          displayName: user.displayName,
          roleLabel: superAdmin ? 'Super Administrator' : 'Authorized Administrator',
          canonicalRole,
          canPublish: true,
          canManageMedia: true,
          uidBound: superAdmin,
          verifiedInAdmins: superAdmin
        })
      };
    }

    return { admin: null, denialReason: 'unauthorized' };
  };

  if (adapterLoader && !options.allowSessionCache) {
    return runVerification();
  }

  let taskPromise: Promise<AdminVerificationResult>;
  taskPromise = runVerification()
    .then(result => {
      if (result.admin) {
        adminVerificationCache.set(cacheKey, {
          result,
          expiresAt: Date.now() + ADMIN_VERIFY_CACHE_TTL_MS
        });
      } else {
        adminVerificationCache.delete(cacheKey);
      }
      return result;
    })
    .finally(() => {
      if (inflightAdminVerification.get(inflightKey) === taskPromise) {
        inflightAdminVerification.delete(inflightKey);
      }
    });

  inflightAdminVerification.set(inflightKey, taskPromise);
  return taskPromise;
}

export async function verifyAdminStatusDetailed(
  user: User | null,
  options?: AdminVerificationOptions
): Promise<AdminVerificationResult> {
  return verifyAdminStatusDetailedWithAdapter(user, options);
}

/**
 * Checks whether an authenticated user is an authorized administrator
 * by UID-bound Firestore records, email whitelist, or Firebase custom claims.
 */
export async function verifyAdminStatus(
  user: User | null,
  options?: AdminVerificationOptions
): Promise<AdminUser | null> {
  const result = await verifyAdminStatusDetailed(user, options);
  return result.admin;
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
          invalidateAdminVerificationCache();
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
            canonicalRole: adminUser.canonicalRole,
            canPublish: adminUser.canPublish,
            isSuperAdmin: Boolean(adminUser.isSuperAdmin)
          }));
          onStateChange(adminUser, false);
        } else {
          // Authenticated as regular non-admin user; deny admin privileges
          invalidateAdminVerificationCache(firebaseUser.uid);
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
  invalidateAdminVerificationCache();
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
