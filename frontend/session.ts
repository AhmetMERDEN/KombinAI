import * as storage from 'expo-secure-store';

import type { WardrobeSnapshot } from '../backend/supabase/functions/_shared/domain';
import type { Session } from './auth';
import { downloadPhoto, ownsPhoto } from './photos';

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

type AccountCache = {
  wardrobe: WardrobeSnapshot;
  photos: Map<string, Uint8Array>;
  favorites: readonly unknown[];
  suggestions: readonly unknown[];
  recentOutfits: string[];
};

const photoBudget = 24 * 1024 * 1024;

// Each login owns a distinct instance, even when the same user signs in again.
export class Account {
  private closed = false;
  private readonly pendingPhotos = new Set<{ path: string }>();
  readonly cache: Partial<AccountCache> = {};

  constructor(readonly session: Session) {}

  close() {
    this.closed = true;
    this.cache.photos?.clear();
    for (const name of Object.keys(this.cache) as (keyof AccountCache)[]) delete this.cache[name];
  }

  invalidateWardrobe() {
    delete this.cache.wardrobe;
  }

  setRecentOutfits(keys: string[] | undefined) {
    if (keys && !this.closed && Date.now() < this.session.expiresAt) this.cache.recentOutfits = keys;
    else delete this.cache.recentOutfits;
  }

  invalidatePhoto(path: string) {
    this.cache.photos?.delete(path);
    for (const request of this.pendingPhotos) {
      if (request.path === path) this.pendingPhotos.delete(request);
    }
  }

  loadPhoto(path: string, show: (bytes: Uint8Array) => void) {
    const request = { path };
    this.pendingPhotos.add(request);
    return this.run(async () => {
      if (!ownsPhoto(this.session, path)) throw new Error('Fotoğraf indirilemedi.');
      return this.cache.photos?.get(path) ?? downloadPhoto(this.session, path);
    }, bytes => {
      if (!this.pendingPhotos.has(request)) return;
      const photos = this.cache.photos ??= new Map<string, Uint8Array>();
      photos.delete(path);
      photos.set(path, bytes);
      let size = 0;
      for (const photo of photos.values()) size += photo.byteLength;
      for (const [oldest, photo] of photos) {
        if (size <= photoBudget) break;
        photos.delete(oldest);
        size -= photo.byteLength;
      }
      show(bytes);
    }).finally(() => this.pendingPhotos.delete(request));
  }

  load<K extends keyof AccountCache>(name: K, request: () => Promise<AccountCache[K]>, show?: (data: AccountCache[K]) => void) {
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
