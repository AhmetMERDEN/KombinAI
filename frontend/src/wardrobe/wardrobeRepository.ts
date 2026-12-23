import {
  categories, colors, subtypes, type Garment, type GarmentLabels, type WardrobeSnapshot,
} from '../../../backend/supabase/functions/_shared/domain';
import type { Session } from '../../auth';
import { ownsPhoto } from '../../photos';
import { key, url } from '../../supabaseConfig';

const fields = 'id,name,category,color,subtype,photoPath:photo_path,updatedAt:updated_at';

export class WardrobeUnavailable extends Error {}

async function request(session: Session, query: string, labels?: GarmentLabels) {
  if (!url || !key || !session.accessToken || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${query}`, {
      method: labels ? 'PATCH' : 'GET',
      headers: {
        apikey: key, Authorization: `Bearer ${session.accessToken}`, 'Cache-Control': 'no-store',
        ...(labels && { 'Content-Type': 'application/json', Prefer: 'return=representation' }),
      },
      body: JSON.stringify(labels),
      signal: controller.signal,
    }).catch(() => {
      throw new WardrobeUnavailable();
    });
    if (response.status === 408 || response.status >= 500) throw new WardrobeUnavailable();
    if (!response.ok) throw new Error();
    const rows = await response.json().catch(error => {
      if (controller.signal.aborted || error instanceof TypeError) throw new WardrobeUnavailable();
      throw error;
    });
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error();
    return rows[0];
  } finally {
    clearTimeout(timeout);
  }
}

function validLabels(labels: GarmentLabels) {
  return typeof labels.name === 'string' && !!labels.name.trim() &&
    categories.includes(labels.category) && colors.includes(labels.color) &&
    (labels.subtype === null || subtypes[labels.category].some(type => type === labels.subtype));
}

export function validGarment(session: Session, item: Garment) {
  return typeof item.id === 'string' && !!item.id && typeof item.updatedAt === 'string' &&
    typeof item.photoPath === 'string' && ownsPhoto(session, item.photoPath) && validLabels(item);
}

export async function getWardrobe(session: Session): Promise<WardrobeSnapshot> {
  // Read the counter and its garments in one statement. Keep the bigint lossless.
  // https://docs.postgrest.org/en/stable/references/api/resource_embedding.html
  const row = await request(session, `accounts?id=eq.${encodeURIComponent(session.userId)}` +
    `&select=id,version:wardrobe_version::text,garments(${fields})&garments.order=updated_at.desc,id`);
  if (row.id !== session.userId || typeof row.version !== 'string' || !/^\d+$/.test(row.version) ||
      !Array.isArray(row.garments) || !row.garments.every((item: Garment) => validGarment(session, item))) {
    throw new Error();
  }
  return { version: row.version, garments: row.garments };
}

export async function updateGarment(session: Session, item: Garment, labels: GarmentLabels): Promise<Garment> {
  if (!validLabels(labels)) throw new Error();
  const { name, category, color, subtype } = labels;
  const saved = await request(session,
    `garments?account_id=eq.${encodeURIComponent(session.userId)}&id=eq.${encodeURIComponent(item.id)}` +
    `&updated_at=eq.${encodeURIComponent(item.updatedAt)}&select=${fields}`,
    { name: name.trim(), category, color, subtype } as GarmentLabels);
  if (saved.id !== item.id || !validGarment(session, saved)) throw new Error();
  return saved;
}
