import type { Garment } from '../../../backend/supabase/functions/_shared/domain';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';
import { validGarment } from '../wardrobe/wardrobeRepository';

export type Favorite = { id: string; garments: Garment[] };
type Piece = Omit<Garment, 'photoPath' | 'updatedAt'> & { photo_path: string; updated_at: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function rpc(session: Session, name: string, body: object): Promise<unknown> {
  if (!url || !key || !session.accessToken || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST', signal: controller.signal, body: JSON.stringify(body),
      headers: { apikey: key, Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
    if (!response.ok) throw new Error();
    if (name !== 'remove_favorite') return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function listFavorites(session: Session): Promise<Favorite[]> {
  const rows = await rpc(session, 'list_favorites', {});
  if (!Array.isArray(rows)) throw new Error();
  return rows.map(row => {
    if (typeof row.id !== 'string' || !uuid.test(row.id) || !Array.isArray(row.garments) ||
        row.garments.length < 1 || row.garments.length > 5) throw new Error();
    const garments = row.garments.map(({ photo_path, updated_at, ...labels }: Piece) => {
      const item = { ...labels, photoPath: photo_path, updatedAt: updated_at } as Garment;
      if (!validGarment(session, item) || !uuid.test(item.id)) throw new Error();
      return item;
    });
    return { id: row.id, garments };
  });
}

export async function saveFavorite(session: Session, garments: Garment[]): Promise<Favorite> {
  const id = await rpc(session, 'save_favorite', { garment_ids: garments.map(item => item.id) });
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error();
  return { id, garments };
}

export async function removeFavorite(session: Session, id: string) {
  await rpc(session, 'remove_favorite', { favorite_id: id });
}
