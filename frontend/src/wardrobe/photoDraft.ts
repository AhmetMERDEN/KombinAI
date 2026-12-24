import { toByteArray } from 'base64-js';

import { isAnalysisOutput, type GarmentLabels, type PhotoAnalysis } from '../../../backend/supabase/functions/_shared/domain';
import { modelRequestTimeoutMs } from '../../../backend/supabase/functions/_shared/modelTimeout';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';

export class DraftUnavailable extends Error {}

export function sendDraft(session: Session, draftId: string, action: 'analyze', uri?: string): Promise<PhotoAnalysis>;
export function sendDraft(session: Session, draftId: string, action: 'discard'): Promise<void>;
export function sendDraft(session: Session, draftId: string, action: 'confirm', corrections?: GarmentLabels): Promise<void>;
export async function sendDraft(session: Session, draftId: string, action: 'analyze' | 'discard' | 'confirm',
  payload?: string | GarmentLabels):
  Promise<PhotoAnalysis | void> {
  if (!key || !url || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  // Allow time for upload and storage in addition to the server's model timeout.
  const timeout = setTimeout(() => controller.abort(), action === 'analyze' ? modelRequestTimeoutMs : 20000);
  try {
    const endpoint = `${url.replace(/\/$/, '')}/functions/v1/photo-intake?action=${action}&draftId=${draftId}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: key, Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': action === 'confirm' ? 'application/json' : 'image/jpeg',
        ...(action === 'analyze' && { 'X-Photo-Analysis': 'gemini' }),
      },
      body: typeof payload === 'string'
        ? toByteArray(payload.slice('data:image/jpeg;base64,'.length)).buffer as ArrayBuffer
        : JSON.stringify(payload),
      signal: controller.signal,
    });
    if (action === 'discard' && response.status === 404) return;
    if (action === 'confirm' && response.status === 404) throw new DraftUnavailable();
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.draftId !== draftId) throw new Error();
    if (action === 'confirm') {
      if (data.status !== 'confirmed' || !data.garment?.id) throw new Error();
      return;
    }
    if (action === 'discard') {
      if (data.status !== 'discarded') throw new Error();
      return;
    }
    if (data.status === 'ready' && isAnalysisOutput(data.labels) && data.labels.category !== null) {
      return { status: 'ready', labels: data.labels };
    }
    if (['needs_retake', 'invalid_category', 'rate_limited', 'retryable'].includes(data.status)) {
      return { status: data.status };
    }
    throw new Error();
  } finally {
    clearTimeout(timeout);
  }
}
