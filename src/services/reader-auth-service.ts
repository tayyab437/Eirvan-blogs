import {
  getFirebaseDB,
  getReaderFirebaseAuth,
  getReaderFirebaseDB
} from './firebase-config';
import type { User } from 'firebase/auth';
import type { ReaderProfile } from '../types/community';
import {
  READER_SESSION_HINT_KEY,
  hasReaderSessionHint,
  normalizePreferredCategories,
  normalizeReaderDisplayName,
  sanitizePlainText,
  setReaderSessionHint
} from '../utils/communitySecurity';

export { READER_SESSION_HINT_KEY, hasReaderSessionHint, setReaderSessionHint };

export interface ReaderSessionState {
  user: User;
  profile: ReaderProfile;
}

function mapDocToReaderProfile(uid: string, data: Record<string, any>): ReaderProfile {
  return {
    uid,
    displayName: normalizeReaderDisplayName(data.displayName, data.email),
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    emailVerified: Boolean(data.emailVerified),
    ...(typeof data.bio === 'string' && data.bio.trim()
      ? { bio: sanitizePlainText(data.bio, 300) }
      : {}),
    preferredCategories: normalizePreferredCategories(data.preferredCategories),
    status: data.status === 'suspended' ? 'suspended' : 'active',
    ...(typeof data.suspensionReason === 'string' && data.suspensionReason.trim()
      ? { suspensionReason: sanitizePlainText(data.suspensionReason, 200) }
      : {}),
    ...(typeof data.deletionRequested === 'boolean'
      ? { deletionRequested: data.deletionRequested }
      : {}),
    ...(typeof data.deletionRequestedAt === 'string' && data.deletionRequestedAt.trim()
      ? { deletionRequestedAt: data.deletionRequestedAt }
      : {}),
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
  };
}

export async function ensureReaderProfileDocument(
  firebaseUser: User,
  overrides?: { displayName?: string; preferredCategories?: string[]; bio?: string }
): Promise<ReaderProfile> {
  const [db, { doc, getDoc, setDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);

  const ref = doc(db, 'readerProfiles', firebaseUser.uid);
  const existing = await getDoc(ref);
  const nowIso = new Date().toISOString();
  const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();

  if (!existing.exists()) {
    const profile: ReaderProfile = {
      uid: firebaseUser.uid,
      displayName: normalizeReaderDisplayName(
        overrides?.displayName || firebaseUser.displayName,
        normalizedEmail
      ),
      email: normalizedEmail,
      emailVerified: Boolean(firebaseUser.emailVerified),
      ...(overrides?.bio ? { bio: sanitizePlainText(overrides.bio, 300) } : {}),
      preferredCategories: normalizePreferredCategories(overrides?.preferredCategories || []),
      status: 'active',
      deletionRequested: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await setDoc(ref, profile);
    return profile;
  }

  const current = mapDocToReaderProfile(firebaseUser.uid, existing.data() || {});
  if (current.emailVerified !== Boolean(firebaseUser.emailVerified)) {
    try {
      await updateDoc(ref, {
        emailVerified: Boolean(firebaseUser.emailVerified),
        updatedAt: nowIso
      });
      current.emailVerified = Boolean(firebaseUser.emailVerified);
      current.updatedAt = nowIso;
    } catch {
      // Non-fatal if rules restrict update
    }
  }
  return current;
}

export function subscribeReaderAuth(
  onChange: (state: ReaderSessionState | null, loading: boolean) => void
): () => void {
  let mounted = true;
  let unsubAuth: (() => void) | null = null;

  Promise.all([getReaderFirebaseAuth(), import('firebase/auth')])
    .then(([{ auth }, { onAuthStateChanged }]) => {
      if (!mounted) return;
      unsubAuth = onAuthStateChanged(auth, async user => {
        if (!mounted) return;
        if (!user) {
          setReaderSessionHint(false);
          onChange(null, false);
          return;
        }
        setReaderSessionHint(true);
        try {
          const profile = await ensureReaderProfileDocument(user);
          if (!mounted) return;
          onChange({ user, profile }, false);
        } catch {
          if (!mounted) return;
          onChange(
            {
              user,
              profile: {
                uid: user.uid,
                displayName: normalizeReaderDisplayName(user.displayName, user.email),
                email: (user.email || '').trim().toLowerCase(),
                emailVerified: Boolean(user.emailVerified),
                preferredCategories: [],
                status: 'active',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
              }
            },
            false
          );
        }
      });
    })
    .catch(() => {
      if (mounted) onChange(null, false);
    });

  return () => {
    mounted = false;
    if (unsubAuth) unsubAuth();
  };
}

export async function registerReaderAccount(params: {
  email: string;
  password: string;
  displayName: string;
  preferredCategories?: string[];
}): Promise<ReaderSessionState> {
  const email = params.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!params.password || params.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const [{ auth }, { createUserWithEmailAndPassword, sendEmailVerification, updateProfile }] =
    await Promise.all([getReaderFirebaseAuth(), import('firebase/auth')]);

  const cred = await createUserWithEmailAndPassword(auth, email, params.password);
  const cleanName = normalizeReaderDisplayName(params.displayName, email);
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  await sendEmailVerification(cred.user).catch(() => {});

  setReaderSessionHint(true);
  const profile = await ensureReaderProfileDocument(cred.user, {
    displayName: cleanName,
    preferredCategories: params.preferredCategories || []
  });
  return { user: cred.user, profile };
}

export async function loginReaderWithEmail(
  email: string,
  password: string
): Promise<ReaderSessionState> {
  const [{ auth }, { signInWithEmailAndPassword }] = await Promise.all([
    getReaderFirebaseAuth(),
    import('firebase/auth')
  ]);
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  setReaderSessionHint(true);
  const profile = await ensureReaderProfileDocument(cred.user);
  return { user: cred.user, profile };
}

export async function loginReaderWithGoogle(): Promise<ReaderSessionState> {
  const [{ auth, googleProvider }, { signInWithPopup }] = await Promise.all([
    getReaderFirebaseAuth(),
    import('firebase/auth')
  ]);
  const cred = await signInWithPopup(auth, googleProvider);
  setReaderSessionHint(true);
  const profile = await ensureReaderProfileDocument(cred.user);
  return { user: cred.user, profile };
}

export async function logoutReader(): Promise<void> {
  setReaderSessionHint(false);
  try {
    const [{ auth }, { signOut }] = await Promise.all([
      getReaderFirebaseAuth(),
      import('firebase/auth')
    ]);
    await signOut(auth);
  } catch {
    // Signed out locally
  }
}

export async function sendReaderPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter your registered email address first.');
  }
  const [{ auth }, { sendPasswordResetEmail }] = await Promise.all([
    getReaderFirebaseAuth(),
    import('firebase/auth')
  ]);
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function resendReaderVerificationEmail(): Promise<void> {
  const [{ auth }, { sendEmailVerification }] = await Promise.all([
    getReaderFirebaseAuth(),
    import('firebase/auth')
  ]);
  if (!auth.currentUser) {
    throw new Error('Please sign in first.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshReaderVerificationStatus(): Promise<ReaderProfile | null> {
  const { auth } = await getReaderFirebaseAuth();
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return ensureReaderProfileDocument(auth.currentUser);
}

export async function updateReaderProfilePreferences(
  uid: string,
  updates: { displayName: string; bio?: string; preferredCategories: string[] }
): Promise<ReaderProfile> {
  const [{ auth }, db, { doc, getDoc, updateDoc }, { updateProfile }] = await Promise.all([
    getReaderFirebaseAuth(),
    getReaderFirebaseDB(),
    import('firebase/firestore'),
    import('firebase/auth')
  ]);

  const cleanName = normalizeReaderDisplayName(updates.displayName, auth.currentUser?.email);
  const cleanBio = sanitizePlainText(updates.bio || '', 300);
  const cleanCats = normalizePreferredCategories(updates.preferredCategories);
  const nowIso = new Date().toISOString();

  if (auth.currentUser && auth.currentUser.uid === uid) {
    await updateProfile(auth.currentUser, { displayName: cleanName }).catch(() => {});
  }

  const ref = doc(db, 'readerProfiles', uid);
  await updateDoc(ref, {
    displayName: cleanName,
    bio: cleanBio,
    preferredCategories: cleanCats,
    ...(auth.currentUser && auth.currentUser.uid === uid
      ? { emailVerified: Boolean(auth.currentUser.emailVerified) }
      : {}),
    updatedAt: nowIso
  });

  const fresh = await getDoc(ref);
  return mapDocToReaderProfile(uid, fresh.data() || {});
}

export async function requestReaderAccountDeletion(uid: string): Promise<ReaderProfile> {
  const [{ auth }, db, { doc, getDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseAuth(),
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  const ref = doc(db, 'readerProfiles', uid);
  await updateDoc(ref, {
    deletionRequested: true,
    deletionRequestedAt: nowIso,
    ...(auth.currentUser && auth.currentUser.uid === uid
      ? { emailVerified: Boolean(auth.currentUser.emailVerified) }
      : {}),
    updatedAt: nowIso
  });
  const snap = await getDoc(ref);
  return mapDocToReaderProfile(uid, snap.data() || {});
}

export async function cancelReaderAccountDeletion(uid: string): Promise<ReaderProfile> {
  const [{ auth }, db, { doc, getDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseAuth(),
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  const ref = doc(db, 'readerProfiles', uid);
  await updateDoc(ref, {
    deletionRequested: false,
    deletionRequestedAt: '',
    ...(auth.currentUser && auth.currentUser.uid === uid
      ? { emailVerified: Boolean(auth.currentUser.emailVerified) }
      : {}),
    updatedAt: nowIso
  });
  const snap = await getDoc(ref);
  return mapDocToReaderProfile(uid, snap.data() || {});
}

// ==========================================
// Admin Reader Moderation Helpers
// ==========================================

export async function fetchAllReaderProfilesAdmin(): Promise<ReaderProfile[]> {
  const [db, { collection, getDocs, orderBy, query, limit }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'readerProfiles'), orderBy('updatedAt', 'desc'), limit(250))
  );
  return snap.docs.map(d => mapDocToReaderProfile(d.id, d.data() || {}));
}

export async function setReaderSuspensionAdmin(
  uid: string,
  suspend: boolean,
  reason?: string
): Promise<void> {
  const [db, { doc, updateDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  const cleanReason = suspend
    ? sanitizePlainText(reason || 'Restricted by editorial moderation.', 200) ||
      'Restricted by editorial moderation.'
    : '';
  await updateDoc(doc(db, 'readerProfiles', uid), {
    status: suspend ? 'suspended' : 'active',
    suspensionReason: cleanReason,
    updatedAt: nowIso
  });
}

export async function clearReaderDeletionRequestAdmin(uid: string): Promise<void> {
  const [db, { doc, updateDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  await updateDoc(doc(db, 'readerProfiles', uid), {
    deletionRequested: false,
    deletionRequestedAt: '',
    updatedAt: new Date().toISOString()
  });
}

export async function purgeReaderFirestoreDataAdmin(
  uid: string
): Promise<{ deletedDocs: number }> {
  const [db, { collection, deleteDoc, doc, getDocs, limit, query, where, writeBatch }] =
    await Promise.all([getFirebaseDB(), import('firebase/firestore')]);

  let deletedDocs = 0;
  const userCollections = ['readerBookmarks', 'readerLists', 'readerReadingHistory'] as const;

  for (const colName of userCollections) {
    for (let pass = 0; pass < 10; pass++) {
      const snap = await getDocs(
        query(collection(db, colName), where('uid', '==', uid), limit(200))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
      deletedDocs += snap.size;
      if (snap.size < 200) break;
    }
  }

  await deleteDoc(doc(db, 'readerProfiles', uid));
  deletedDocs += 1;
  return { deletedDocs };
}

export async function dismissReaderDeletionRequestAdmin(uid: string): Promise<void> {
  await purgeReaderFirestoreDataAdmin(uid);
}

