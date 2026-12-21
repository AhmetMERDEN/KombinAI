import { File, Paths } from 'expo-file-system';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Account } from '../../session';

const pendingKey = 'kombinai.pendingPhoto.v1';
const options: picker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false };

// Expo SDK 58 writes UUID-named copies under ImagePicker. Never delete gallery originals.
export function releasePhoto(uri?: string) {
  if (!uri?.startsWith('file:///')) return;
  try {
    const root = Paths.cache.uri.replace(/\/$/, '') + '/ImagePicker/';
    if (!uri.startsWith(root) || !/^[\da-f-]{36}\.[a-z0-9]+$/i.test(uri.slice(root.length))) return;
    new File(uri).delete();
  } catch {
    // The OS can evict a cache file before the preview closes.
  }
}

// https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/#imagepickergetpendingresultasync
async function select(account: Account, source: 'camera' | 'gallery' | 'pending') {
  const owner = `${account.session.userId}.${account.session.expiresAt}`;
  if (source === 'pending') {
    if (Platform.OS !== 'android') return null;
    const marker = await storage.getItemAsync(pendingKey).catch(() => null);
    const result = await picker.getPendingResultAsync();
    if (marker) await storage.deleteItemAsync(pendingKey).catch(() => {});
    if (!result || 'code' in result) return null;
    if (marker === owner) return result;
    result.assets?.forEach(asset => releasePhoto(asset.uri));
    return null;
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

export async function pickPhoto(account: Account, source: 'camera' | 'gallery' | 'pending',
  show: (uri: string) => void) {
  let unclaimed: string | undefined;
  try {
    await account.run(async () => {
      const result = await select(account, source);
      if (!result || result.canceled) return;
      const [asset] = result.assets;
      if (result.assets.length !== 1 || (asset.type && asset.type !== 'image') ||
          !/^(file|content):\/\/.+/.test(asset.uri)) {
        result.assets.forEach(item => releasePhoto(item.uri));
        throw new Error('Geçersiz fotoğraf');
      }
      unclaimed = asset.uri;
      return asset.uri;
    }, uri => {
      if (uri) show(uri);
      unclaimed = undefined;
    });
  } finally {
    // Account.run drops late results when the session has ended.
    releasePhoto(unclaimed);
  }
}
