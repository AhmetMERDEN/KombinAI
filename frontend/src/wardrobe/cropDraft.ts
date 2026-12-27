import { fromByteArray, toByteArray } from 'base64-js';
import { uuid } from 'expo';

import type { GarmentLabels } from '../../../backend/supabase/functions/_shared/domain';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';
import { maxBytes, preparePhoto, type Region } from './preparePhoto';

export type CropDraft = {
  draftId: string;
  region: Region;
  status: 'new' | 'ready' | 'saved' | 'failed' | 'skipped';
  labels: GarmentLabels;
  uri?: string;
  uploaded?: boolean;
  confirming?: boolean;
};

export function newDraft(region: Region): CropDraft {
  return { draftId: uuid.v4(), region, status: 'new',
    labels: { name: '', category: 'top', color: 'unknown', subtype: null } };
}

function validRegion(box: Region) {
  return box && [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
    box.x >= 0 && box.y >= 0 && box.width > 0 && box.height > 0 &&
    box.x + box.width <= 1.0000001 && box.y + box.height <= 1.0000001;
}

const prefix = 'data:image/jpeg;base64,';

// The background flood fill needs a border around the detected foreground.
// Keep the original bounds when padding would include another item.
function withBorder(box: Region, _: number, boxes: Region[]): Region {
  const x = Math.max(0, box.x - 0.02);
  const y = Math.max(0, box.y - 0.02);
  const right = Math.min(1, box.x + box.width + 0.02);
  const bottom = Math.min(1, box.y + box.height + 0.02);
  if (boxes.some(other => other !== box && other.x < right && other.x + other.width > x &&
      other.y < bottom && other.y + other.height > y)) return box;
  return { x, y, width: right - x, height: bottom - y };
}

export async function prepareCrop(uri: string, region: Region): Promise<string> {
  if (!validRegion(region)) throw new Error();
  return prefix + fromByteArray(await preparePhoto(uri, region));
}

// Both endpoints process bytes in memory without an external provider.
async function processPhoto(session: Session, uri: string, endpoint: 'detect-items' | 'clean-photo') {
  if (!key || !url || Date.now() >= session.expiresAt || !uri.startsWith(prefix)) throw new Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url.replace(/\/$/, '') + '/functions/v1/' + endpoint, {
      method: 'POST', signal: controller.signal,
      headers: { apikey: key, Authorization: 'Bearer ' + session.accessToken, 'Content-Type': 'image/jpeg',
        ...(endpoint === 'detect-items' ? { 'X-Item-Detection': 'local' } : { 'X-Photo-Cleanup': 'white-background' }) },
      body: toByteArray(uri.slice(prefix.length)).buffer as ArrayBuffer,
    });
    if (!response.ok) throw new Error();
    if (endpoint === 'detect-items') {
      const boxes: Region[] = await response.json();
      if (!Array.isArray(boxes) || boxes.length > 5 || !boxes.every(validRegion)) throw new Error();
      return boxes.map(withBorder);
    }
    if (response.headers.get('content-type') !== 'image/jpeg') throw new Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes || bytes[0] !== 255 || bytes[1] !== 216 ||
        bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error();
    return prefix + fromByteArray(bytes);
  } finally {
    clearTimeout(timeout);
  }
}

export async function detectItems(session: Session, uri: string) {
  const result = await processPhoto(session, uri, 'detect-items');
  if (typeof result === 'string') throw new Error();
  return result;
}

export async function requestCleanPhoto(session: Session, uri: string) {
  const result = await processPhoto(session, uri, 'clean-photo');
  if (typeof result !== 'string') throw new Error();
  return result;
}
