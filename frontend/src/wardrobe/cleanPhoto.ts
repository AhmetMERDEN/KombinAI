import { fromByteArray, toByteArray } from 'base64-js';

import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';
import { maxBytes } from './preparePhoto';

const prefix = 'data:image/jpeg;base64,';

export async function requestCleanPhoto(session: Session, uri: string, signal: AbortSignal): Promise<string | null> {
  if (!key || !url || !session.accessToken || Date.now() >= session.expiresAt ||
      signal.aborted || !uri.startsWith(prefix)) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 20000);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/clean-photo`, {
      method: 'POST',
      headers: {
        apikey: key, Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'image/jpeg', 'X-Photo-Cleanup': 'white-background',
      },
      body: toByteArray(uri.slice(prefix.length)).buffer as ArrayBuffer,
      signal: controller.signal,
    });
    if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg' ||
        Number(response.headers.get('Content-Length')) > maxBytes) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (controller.signal.aborted || bytes.length > maxBytes || bytes[0] !== 255 || bytes[1] !== 216 ||
        bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) return null;
    return prefix + fromByteArray(bytes);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
