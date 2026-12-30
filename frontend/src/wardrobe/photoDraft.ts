import { toByteArray } from 'base64-js';

import { isAnalysisOutput, type GarmentLabels, type PhotoAnalysis } from '../../../backend/supabase/functions/_shared/domain';
import { modelRequestTimeoutMs } from '../../../backend/supabase/functions/_shared/modelTimeout';
import type { CaptureMode } from './captureGuide';
import { maxBytes } from './preparePhoto';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';

export class DraftUnavailable extends Error {}
export type DraftAnalysis = (Extract<PhotoAnalysis, { status: 'ready' }> & { preview: string })
  | { status: Exclude<PhotoAnalysis['status'], 'ready'> | 'cleanup_failed'; preview?: never };

export function sendDraft(session: Session, draftId: string, action: 'analyze', uri?: string, mode?: CaptureMode): Promise<DraftAnalysis>;
export function sendDraft(session: Session, draftId: string, action: 'discard'): Promise<void>;
export function sendDraft(session: Session, draftId: string, action: 'crop', uri: string): Promise<void>;
export function sendDraft(session: Session, draftId: string, action: 'confirm-crop', corrections: GarmentLabels): Promise<void>;
export function sendDraft(session: Session, draftId: string, action: 'confirm', corrections?: GarmentLabels): Promise<void>;
export async function sendDraft(session: Session, draftId: string, action: 'analyze' | 'discard' | 'confirm' | 'crop' | 'confirm-crop',
  payload?: string | GarmentLabels, mode?: CaptureMode):
  Promise<DraftAnalysis | void> {
  if (!key || !url || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  const confirming = action === 'confirm' || action === 'confirm-crop';
  // Allow time for upload and storage in addition to the server's model timeout.
  const timeout = setTimeout(() => controller.abort(), action === 'analyze' ? modelRequestTimeoutMs : 20000);
  try {
    const endpoint = `${url.replace(/\/$/, '')}/functions/v1/photo-intake?action=${action}&draftId=${draftId}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: key, Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': confirming ? 'application/json' : 'image/jpeg',
        ...(action === 'analyze' && { 'X-Photo-Analysis': 'gemini', 'X-Photo-Cleanup': 'catalog' }),
        ...(action === 'analyze' && mode && { 'X-Studio-Mode': mode }),
      },
      body: typeof payload === 'string'
        ? toByteArray(payload.slice('data:image/jpeg;base64,'.length)).buffer as ArrayBuffer
        : JSON.stringify(payload),
      signal: controller.signal,
    });
    if (action === 'discard' && response.status === 404) return;
    if ((confirming || action === 'crop') && response.status === 404) throw new DraftUnavailable();
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.draftId !== draftId) throw new Error();
    if (action === 'crop') {
      if (data.status !== 'uploaded') throw new Error();
      return;
    }
    if (confirming) {
      if (data.status !== 'confirmed' || !data.garment?.id) throw new Error();
      return;
    }
    if (action === 'discard') {
      if (data.status !== 'discarded') throw new Error();
      return;
    }
    if (data.status === 'ready' && isAnalysisOutput(data.labels) && data.labels.category !== null) {
      if (typeof data.preview !== 'string' || !data.preview.startsWith('/9j/') ||
          data.preview.length > 4 * Math.ceil(maxBytes / 3) || payload === 'data:image/jpeg;base64,' + data.preview) {
        return { status: 'cleanup_failed' };
      }
      return { status: 'ready', labels: data.labels,
        preview: 'data:image/jpeg;base64,' + data.preview };
    }
    if (['cleanup_failed', 'needs_retake', 'invalid_category', 'rate_limited', 'retryable'].includes(data.status)) {
      return { status: data.status };
    }
    throw new Error();
  } finally {
    clearTimeout(timeout);
  }
}
