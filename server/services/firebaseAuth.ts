import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

function getFirebaseAdminAuth() {
  if (!firebaseConfig?.projectId || firebaseConfig.projectId === 'remixed-project-id') {
    throw new Error('Firebase project is not configured.');
  }
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
  return getAuth(app);
}

// Cryptographic ID token verification only (requires zero IAM permissions)
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const adminAuth = getFirebaseAdminAuth();
  return adminAuth.verifyIdToken(idToken);
}
