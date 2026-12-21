import { toByteArray } from 'base64-js';

import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';

export async function sendDraft(session: Session, draftId: string, action: 'analyze' | 'discard', uri?: string) {
  if (!key || !url || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const endpoint = `${url.replace(/\/$/, '')}/functions/v1/photo-intake?action=${action}&draftId=${draftId}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'image/jpeg' },
      body: uri ? toByteArray(uri.slice('data:image/jpeg;base64,'.length)).buffer as ArrayBuffer : undefined,
      signal: controller.signal,
    });
    if (action === 'discard' && response.status === 404) return;
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.draftId !== draftId || data.status !== (action === 'discard' ? 'discarded' : 'uploaded')) {
      throw new Error();
    }
  } finally {
    clearTimeout(timeout);
  }
}
