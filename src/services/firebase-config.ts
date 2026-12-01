import type { FirebaseApp } from 'firebase/app';
import type { Firestore } from 'firebase/firestore';
import type { Auth, GoogleAuthProvider } from 'firebase/auth';
import type { FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

let _app: FirebaseApp | null = null;
let _db: Firestore | null = null;
let _auth: Auth | null = null;
let _googleProvider: GoogleAuthProvider | null = null;
let _storage: FirebaseStorage | null = null;

export async function getFirebaseApp(): Promise<FirebaseApp> {
  if (!_app) {
    const { initializeApp, getApps, getApp } = await import('firebase/app');
    _app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  }
  return _app;
}

export async function getFirebaseDB(): Promise<Firestore> {
  if (!_db) {
    const [app, { initializeFirestore }] = await Promise.all([
      getFirebaseApp(),
      import('firebase/firestore')
    ]);
    // Auto-detect long polling prevents WebChannel hangs inside constrained frames/proxies
    _db = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    }, firebaseConfig.firestoreDatabaseId);
  }
  return _db;
}

export async function getFirebaseAuth(): Promise<{ auth: Auth; googleProvider: GoogleAuthProvider }> {
  if (!_auth || !_googleProvider) {
    const [app, { getAuth, GoogleAuthProvider }] = await Promise.all([
      getFirebaseApp(),
      import('firebase/auth')
    ]);
    _auth = getAuth(app);
    _googleProvider = new GoogleAuthProvider();
  }
  return { auth: _auth, googleProvider: _googleProvider };
}

export async function getFirebaseStorage(): Promise<FirebaseStorage> {
  if (!_storage) {
    const [app, { getStorage }] = await Promise.all([
      getFirebaseApp(),
      import('firebase/storage')
    ]);
    _storage = getStorage(app);
    _storage.maxUploadRetryTime = 2000;
    _storage.maxOperationRetryTime = 2000;
  }
  return _storage;
}
