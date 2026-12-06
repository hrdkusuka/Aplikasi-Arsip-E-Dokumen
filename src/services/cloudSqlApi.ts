import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { AppState } from '../types';

export interface ServerLoadResult {
  success: boolean;
  hasData?: boolean;
  state?: Partial<AppState> | null;
  updatedAt?: string | null;
  authUser?: {
    uid: string;
    email: string;
    displayName: string | null;
  };
  error?: string;
}

export interface ServerSaveResult {
  success: boolean;
  updatedAt?: string;
  error?: string;
}

let inMemoryIdToken: string | null = null;

export function setInMemoryIdToken(token: string | null) {
  inMemoryIdToken = token;
}

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) {
    inMemoryIdToken = null;
    return null;
  }
  const token = await user.getIdToken(forceRefresh);
  inMemoryIdToken = token;
  return token;
}

export function subscribeFirebaseAuth(
  callback: (user: User | null, token: string | null) => void
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      inMemoryIdToken = null;
      callback(null, null);
      return;
    }
    try {
      const token = await user.getIdToken();
      inMemoryIdToken = token;
      callback(user, token);
    } catch {
      inMemoryIdToken = null;
      callback(user, null);
    }
  });
}

export async function signInWithGoogleAccount(): Promise<{
  user: User;
  token: string;
}> {
  const credential = await signInWithPopup(auth, googleAuthProvider);
  const token = await credential.user.getIdToken();
  inMemoryIdToken = token;
  return { user: credential.user, token };
}

export async function signOutGoogleAccount(): Promise<void> {
  inMemoryIdToken = null;
  await signOut(auth);
}

export async function loadArchiveStateFromServer(
  explicitToken?: string | null
): Promise<ServerLoadResult> {
  try {
    const token = explicitToken || inMemoryIdToken || (await getFreshIdToken());
    if (!token) {
      return { success: false, error: 'Sesi autentikasi belum aktif.' };
    }

    const res = await fetch('/api/state', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        error: errData.error || `Gagal memuat data (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as ServerLoadResult;
    return data;
  } catch (error) {
    console.error('loadArchiveStateFromServer error:', error);
    return {
      success: false,
      error: 'Gagal terhubung ke server aplikasi.',
    };
  }
}

export async function saveArchiveStateToServer(
  state: AppState,
  explicitToken?: string | null
): Promise<ServerSaveResult> {
  try {
    const token = explicitToken || inMemoryIdToken || (await getFreshIdToken());
    if (!token) {
      return { success: false, error: 'Sesi autentikasi belum aktif.' };
    }

    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ state }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        error: errData.error || `Gagal menyimpan data (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as ServerSaveResult;
    return data;
  } catch (error) {
    console.error('saveArchiveStateToServer error:', error);
    return {
      success: false,
      error: 'Gagal menyimpan data ke server.',
    };
  }
}
