import type {
  Category, Garment, RankingRequest, WardrobeSnapshot,
} from '../../../backend/supabase/functions/_shared/domain';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';
import { buildCandidates } from './buildCandidates';

type Outfit = { code: string; reason: string; garments: Garment[] };
export type Recommendation =
  | { status: 'ready'; outfits: Outfit[] }
  | { status: 'missing'; missing: Category[] }
  | { status: 'stale' | 'failed' | 'rate_limited' };

export async function recommendOutfits(session: Session, snapshot: WardrobeSnapshot,
  anchorId: string | undefined, signal: AbortSignal): Promise<Recommendation> {
  const { candidates, missing } = buildCandidates(snapshot.garments, anchorId);
  if (missing.length) return { status: 'missing', missing };
  if (!candidates.length) return { status: 'stale' };
  if (!url || !key || !session.accessToken || Date.now() >= session.expiresAt) throw new Error();

  const body: RankingRequest = { version: snapshot.version, candidates };
  const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/rank-outfits`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 409) return { status: 'stale' };
  if (!response.ok) throw new Error();
  const ranking = await response.json();
  if (ranking?.status === 'rate_limited') return { status: 'rate_limited' };
  if (ranking?.status !== 'ready' || !Array.isArray(ranking.results)) return { status: 'failed' };

  // Codes are local to this request. Only the wardrobe supplies garments and photo paths.
  const byId = new Map(snapshot.garments.map(item => [item.id, item]));
  const remaining = new Map(candidates.map(candidate => [candidate.code, candidate.garmentIds]));
  const outfits: Outfit[] = [];
  for (const row of ranking.results) {
    const ids = remaining.get(row?.code);
    if (!ids || typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 160) continue;
    remaining.delete(row.code);
    outfits.push({ code: row.code, reason: row.reason.trim(), garments: ids.map(id => byId.get(id)!) });
    if (outfits.length === 3) break;
  }
  return outfits.length ? { status: 'ready', outfits } : { status: 'failed' };
}
