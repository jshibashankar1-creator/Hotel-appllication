import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

let firebaseApp = null;
let initAttempted = false;
let initError = null;

function parseServiceAccount(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && !trimmed.startsWith('{"'))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  const parsed = JSON.parse(trimmed);
  if (parsed && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

export function initFirebase() {
  if (firebaseApp) return firebaseApp;
  const existingApps = getApps();
  if (existingApps.length > 0) {
    firebaseApp = existingApps[0];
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

    firebaseApp = initializeApp({
      credential: cert(serviceAccount),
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
    projectId: ready ? firebaseApp?.options?.projectId || process.env.FIREBASE_PROJECT_ID || 'hotelhub-b612a' : null,
    error: ready ? null : initError,
  };
}

export function getFirebaseMessaging() {
  const app = initFirebase();
  return app ? getMessaging(app) : null;
}

export function resetFirebaseForTests() {
  initAttempted = false;
  initError = null;
  firebaseApp = null;
}
