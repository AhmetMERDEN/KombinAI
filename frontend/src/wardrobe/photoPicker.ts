import { fromByteArray } from 'base64-js';
import { Directory, File, Paths } from 'expo-file-system';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Account } from '../../session';
import { preparePhoto } from './preparePhoto';

const pendingKey = 'kombinai.pendingPhoto.v1';
const options: picker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false };

// Run before any new picker or encoder work. Preserve Android's pending single photo.
export async function clearInterruptedPhotos() {
  const pending = Platform.OS === 'android' && await storage.getItemAsync(pendingKey).catch(() => true);
  for (const name of ['ImageManipulator', 'ImagePicker', 'Camera']) {
    if (name === 'ImagePicker' && pending) continue;
    try {
      const directory = new Directory(Paths.cache, name);
      if (!directory.exists) continue;
      for (const file of directory.list()) {
        if (file instanceof File && /^[\da-f-]{36}\.(jpe?g|png|heic|heif|webp|avif)$/i.test(file.name)) {
          try { file.delete(); } catch { /* Retry on next start. */ }
        }
      }
    } catch {
      // Cache directories may be evicted by the OS.
    }
  }
}

// Expo SDK 58 writes UUID-named copies under ImagePicker. Never delete gallery originals.
function releasePhoto(uri?: string, folder: 'ImagePicker' | 'Camera' = 'ImagePicker') {
  if (!uri?.startsWith('file:///')) return;
  try {
    const root = Paths.cache.uri.replace(/\/$/, '') + '/' + folder + '/';
    if (!uri.startsWith(root) || !/^[\da-f-]{36}\.[a-z0-9]+$/i.test(uri.slice(root.length))) return;
    new File(uri).delete();
  } catch {
    // The OS can evict a cache file before the preview closes.
  }
}

export function releaseCapture(uri: string) {
  releasePhoto(uri, 'Camera');
}

export async function prepareCapture(account: Account, uri: string, show: (uri: string) => void) {
  try {
    await account.run(() => preparePhoto(uri), bytes => show('data:image/jpeg;base64,' + fromByteArray(bytes)));
  } finally {
    releaseCapture(uri);
  }
}

// https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/#imagepickergetpendingresultasync
async function select(account: Account, source: 'camera' | 'gallery' | 'pending' | 'multi') {
  if (source === 'multi') return picker.launchImageLibraryAsync(options);
  const owner = `${account.session.userId}.${account.session.expiresAt}`;
  if (source === 'pending') {
    if (Platform.OS !== 'android') return null;
    const marker = await storage.getItemAsync(pendingKey).catch(() => null);
    try {
      const result = await picker.getPendingResultAsync();
      if (!result) return null;
      if ('code' in result) throw new Error('Fotoğraf açılamadı');
      if (marker === owner) return result;
      result.assets?.forEach(asset => releasePhoto(asset.uri));
      return null;
    } catch (error) {
      if (marker === owner) throw error;
      return null;
    } finally {
      if (marker) await storage.deleteItemAsync(pendingKey).catch(() => {});
    }
  }

  const android = Platform.OS === 'android';
  if (android) await storage.setItemAsync(pendingKey, owner);
  try {
    return source === 'camera'
      ? await picker.launchCameraAsync(options)
      : await picker.launchImageLibraryAsync(options);
  } finally {
    if (android) await storage.deleteItemAsync(pendingKey).catch(() => {});
  }
}

export async function pickPhoto(account: Account, source: 'camera' | 'gallery' | 'pending' | 'multi',
  show: (uri: string) => void) {
  await account.run(async () => {
    const result = await select(account, source);
    if (!result || result.canceled) return;
    try {
      const [asset] = result.assets;
      if (result.assets.length !== 1 || (asset.type && asset.type !== 'image') ||
          !/^(file|content):\/\/.+/.test(asset.uri)) {
        throw new Error('Geçersiz fotoğraf');
      }
      return await preparePhoto(asset.uri);
    } finally {
      result.assets.forEach(item => releasePhoto(item.uri));
    }
  }, bytes => {
    // Account.run drops late results when the session has ended.
    if (bytes) show('data:image/jpeg;base64,' + fromByteArray(bytes));
  });
}
