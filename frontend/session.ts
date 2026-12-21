import * as storage from 'expo-secure-store';

import type { Session } from './auth';
import { downloadPhoto } from './photos';

const key = 'kombinai.session.v1';

export function saveSession(session: Session) {
  return storage.setItemAsync(key, JSON.stringify(session), {
    keychainAccessible: storage.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export function clearSession() {
  return storage.deleteItemAsync(key);
}

export async function restoreSession(): Promise<Session | null> {
  const raw = await storage.getItemAsync(key);
  if (raw === null) return null;
  let session;
  try {
    session = JSON.parse(raw);
  } catch {
    session = null;
  }
  if (typeof session?.userId === 'string' && session.userId.trim() &&
      typeof session.accessToken === 'string' && session.accessToken.trim() &&
      Number.isSafeInteger(session.expiresAt) && session.expiresAt > Date.now()) {
    return session;
  }
  await clearSession();
  return null;
}

type Collection = 'items' | 'photos' | 'favorites' | 'suggestions';

// Each login owns a distinct instance, even when the same user signs in again.
export class Account {
  private closed = false;
  readonly cache: Partial<Record<Collection, readonly unknown[]>> = {};

  constructor(readonly session: Session) {}

  close() {
    this.closed = true;
    for (const name of Object.keys(this.cache) as Collection[]) delete this.cache[name];
  }

  loadPhoto(path: string, show: (bytes: Uint8Array) => void) {
    return this.load('photos', async () => [await downloadPhoto(this.session, path)],
      ([bytes]) => show(bytes));
  }

  load<T>(name: Collection, request: () => Promise<T[]>, show?: (data: T[]) => void) {
    return this.run(request, data => {
      this.cache[name] = data;
      show?.(data);
    });
  }

  async run<T>(request: () => Promise<T>, show: (data: T) => void) {
    if (this.closed || Date.now() >= this.session.expiresAt) return;
    let data;
    try {
      data = await request();
    } catch (error) {
      if (!this.closed && Date.now() < this.session.expiresAt) throw error;
      return;
    }
    if (this.closed || Date.now() >= this.session.expiresAt) return;
    show(data);
  }
}
