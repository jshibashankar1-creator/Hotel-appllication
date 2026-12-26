import admin from 'firebase-admin';

let firebaseApp = null;
let initAttempted = false;
let initError = null;

function parseServiceAccount(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parsed = JSON.parse(trimmed);
  if (parsed && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

export function initFirebase() {
  if (firebaseApp) return firebaseApp;
  if (admin.apps && admin.apps.length > 0) {
    firebaseApp = admin.apps[0];
    return firebaseApp;
  }
  if (initAttempted) return null;
  initAttempted = true;

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) {
    initError = 'FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not set.';
    console.warn(`⚠️ [FCM] ${initError} Push delivery disabled; in-app notifications remain active.`);
    return null;
  }

  try {
    const serviceAccount = parseServiceAccount(rawJson);
    if (!serviceAccount?.project_id || !serviceAccount?.client_email || !serviceAccount?.private_key) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields (project_id, client_email, private_key).');
    }

    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: serviceAccount.project_id,
    });
    initError = null;
    console.log(`🔔 [FCM] Firebase Admin initialized for project: ${serviceAccount.project_id}`);
    return firebaseApp;
  } catch (err) {
    initError = err.message;
    console.error('❌ [FCM] Firebase Admin initialization failed:', err.message);
    return null;
  }
}

export function isFirebaseReady() {
  return Boolean(initFirebase());
}

export function getFirebaseStatus() {
  const ready = isFirebaseReady();
  return {
    ready,
    projectId: ready ? firebaseApp?.options?.projectId || process.env.FIREBASE_PROJECT_ID || 'hotelhub-d9daf' : null,
    error: ready ? null : initError,
  };
}

export function getFirebaseMessaging() {
  const app = initFirebase();
  return app ? admin.messaging(app) : null;
}

export function resetFirebaseForTests() {
  initAttempted = false;
  initError = null;
  firebaseApp = null;
}
