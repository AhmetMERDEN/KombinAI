import { neutrals } from '../../../backend/supabase/functions/_shared/compatibility';
import { priority, type Context, type EventKind } from '../../../backend/supabase/functions/_shared/context';
import { colorNames, subtypeCode, subtypeNames } from '../../../backend/supabase/functions/_shared/domain';
import type {
  Category, Garment, RankingRequest, WardrobeSnapshot,
} from '../../../backend/supabase/functions/_shared/domain';
import type { Session } from '../../auth';
import { key, url } from '../../supabaseConfig';
import { buildCandidates } from './buildCandidates';

export const eventNames: Record<EventKind, string> = {
  daily: 'Günlük', work: 'İş', school: 'Okul', occasion: 'Davet',
};

type Outfit = { code: string; reason: string; garments: Garment[] };
export type Recommendation =
  | { status: 'ready' | 'basic' | 'rate_limited'; outfits: Outfit[] }
  | { status: 'missing'; missing: Category[] }
  | { status: 'stale' | 'failed' };

function colorMatch(garments: Garment[]) {
  const known = garments.map(({ color }) => (colorNames[color] ?? color).toLocaleLowerCase('tr'))
    .filter(color => color !== 'bilinmiyor' && color !== 'çok renkli');
  if (known.length < 2) {
    const reason = garments.some(item => item.category === 'one_piece')
      ? 'Tek parça, kombinin temelini oluşturuyor.' : 'Üst ve alt parçayı birlikte giyebilirsin.';
    return { score: 0, reason };
  }
  const palette = new Set(known);
  if (palette.size === 1) return { score: 3, reason: 'Aynı rengin tekrarı görünümü sade tutuyor.' };
  const accents = [...palette].filter(color => !neutrals.has(color));
  if (!accents.length) return { score: 2, reason: 'Nötr tonlar sade bir bütünlük sağlıyor.' };
  if (accents.length === 1) return { score: 2, reason: 'Nötr tonlar diğer rengi öne çıkarıyor.' };
  return { score: 1, reason: 'Farklı renkler kombine hareket katıyor.' };
}

async function requestRanking(session: Session, body: RankingRequest, signal: AbortSignal) {
  if (!url || !key) return null;
  const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/rank-outfits`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 409) return { error: 'stale' } as const;
  if (response.status === 429) return { ranking: { status: 'rate_limited' } };
  if (response.status >= 500 || response.status === 408) return null;
  if (!response.ok) return { error: 'failed' } as const;
  return { ranking: await response.json() };
}

export async function recommendOutfits(session: Session, snapshot: WardrobeSnapshot,
  anchorId: string | undefined, signal: AbortSignal, context: Context = {}): Promise<Recommendation> {
  const { candidates, missing } = buildCandidates(snapshot.garments, anchorId);
  if (missing.length) return { status: 'missing', missing };
  if (!candidates.length) return { status: 'stale' };
  if (!session.accessToken || Date.now() >= session.expiresAt) throw new Error();

  const body: RankingRequest = { version: snapshot.version, candidates };
  if (context.event || context.style) body.context = context;
  // Some transports don't settle fetch or response.json() when the request is aborted.
  const aborted = new Promise<null>(resolve => {
    signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const response = await Promise.race([requestRanking(session, body, signal), aborted]).catch(() => null);
  if (response?.error) return { status: response.error };
  const ranking = response?.ranking;

  // Codes are local to this request. Only the wardrobe supplies garments and photo paths.
  const byId = new Map(snapshot.garments.map(item => [item.id, item]));
  const remaining = new Map(candidates.map(candidate => [candidate.code, candidate.garmentIds]));
  const outfits: Outfit[] = [];
  const results = ranking?.status === 'ready' && Array.isArray(ranking.results) ? ranking.results : [];
  for (const row of results) {
    const ids = remaining.get(row?.code);
    if (!ids || typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 160) continue;
    remaining.delete(row.code);
    outfits.push({ code: row.code, reason: row.reason.trim(), garments: ids.map(id => byId.get(id)!) });
    if (outfits.length === 3) break;
  }
  if (outfits.length) return { status: 'ready', outfits };

  const basic = candidates.map(({ code, garmentIds }) => {
    const garments = garmentIds.map(id => byId.get(id)!);
    const [matches = 0, style = 0] = priority(garments, context);
    const { score, reason } = colorMatch(garments);
    if (!matches || !context.event) return { code, garments, matches, style, score, reason };
    const labels = garments.flatMap(item => item.subtype && priority([item], context)[0] > 0
      ? [subtypeNames[subtypeCode(item.subtype)]] : []);
    const event = context.event === 'daily' ? 'günlük kullanım' : eventNames[context.event].toLocaleLowerCase('tr');
    return { code, garments, matches, style, score, reason: `${labels.join(' ve ')} ${event} için uygun. ${reason}` };
  });
  basic.sort((a, b) => b.matches - a.matches || b.style - a.style || b.score - a.score);
  return { status: ranking?.status === 'rate_limited' ? 'rate_limited' : 'basic', outfits: basic.slice(0, 3) };
}
