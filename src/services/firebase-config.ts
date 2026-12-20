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

let _readerApp: FirebaseApp | null = null;
let _readerDb: Firestore | null = null;
let _readerAuth: Auth | null = null;
let _readerGoogleProvider: GoogleAuthProvider | null = null;

export const READER_FIREBASE_APP_NAME = 'eirvan-reader';

export async function getFirebaseApp(): Promise<FirebaseApp> {
  if (!_app) {
    const { initializeApp, getApps, getApp } = await import('firebase/app');
    const existingDefault = getApps().find(app => app.name === '[DEFAULT]');
    _app = existingDefault || (getApps().length === 0 ? initializeApp(firebaseConfig) : getApp());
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

export async function getReaderFirebaseApp(): Promise<FirebaseApp> {
  if (!_readerApp) {
    const { initializeApp, getApps } = await import('firebase/app');
    const existing = getApps().find(app => app.name === READER_FIREBASE_APP_NAME);
    _readerApp = existing || initializeApp(firebaseConfig, READER_FIREBASE_APP_NAME);
  }
  return _readerApp;
}

export async function getReaderFirebaseDB(): Promise<Firestore> {
  if (!_readerDb) {
    const [app, { initializeFirestore }] = await Promise.all([
      getReaderFirebaseApp(),
      import('firebase/firestore')
    ]);
    _readerDb = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    }, firebaseConfig.firestoreDatabaseId);
  }
  return _readerDb;
}

export async function getReaderFirebaseAuth(): Promise<{ auth: Auth; googleProvider: GoogleAuthProvider }> {
  if (!_readerAuth || !_readerGoogleProvider) {
    const [app, { getAuth, GoogleAuthProvider }] = await Promise.all([
      getReaderFirebaseApp(),
      import('firebase/auth')
    ]);
    _readerAuth = getAuth(app);
    _readerGoogleProvider = new GoogleAuthProvider();
  }
  return { auth: _readerAuth, googleProvider: _readerGoogleProvider };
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
