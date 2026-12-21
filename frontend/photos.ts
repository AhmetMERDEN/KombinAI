import type { Session } from './auth';
import { key, url } from './supabaseConfig';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const photoPath = new RegExp(`^(${uuid})/${uuid}[.]jpg$`);

export function ownsPhoto(session: Session, path: string) {
  return photoPath.exec(path)?.[1] === session.userId;
}

export async function downloadPhoto(session: Session, path: string): Promise<Uint8Array> {
  if (!url || !key || !session.accessToken || !ownsPhoto(session, path)) {
    throw new Error('Fotoğraf indirilemedi.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    // https://supabase.com/docs/guides/storage/serving/downloads#private-buckets
    const endpoint = `${url.replace(/\/$/, '')}/storage/v1/object/authenticated/wardrobe-photos`;
    const response = await fetch(`${endpoint}/${path}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${session.accessToken}`,
        'Cache-Control': 'no-store',
      },
      signal: controller.signal,
    });
    if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg') {
      throw new Error();
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new Error('Fotoğraf indirilemedi.');
  } finally {
    clearTimeout(timeout);
  }
}
