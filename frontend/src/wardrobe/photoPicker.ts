import { fromByteArray } from 'base64-js';
import { File, Paths } from 'expo-file-system';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Account } from '../../session';
import { preparePhoto } from './preparePhoto';

const pendingKey = 'kombinai.pendingPhoto.v1';
const options: picker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false };

// Expo SDK 58 writes UUID-named copies under ImagePicker. Never delete gallery originals.
function releasePhoto(uri?: string) {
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

export async function pickPhoto(account: Account, source: 'camera' | 'gallery' | 'pending',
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
