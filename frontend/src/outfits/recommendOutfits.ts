import { neutrals } from '../../../backend/supabase/functions/_shared/compatibility';
import { isWeather, priority, type Context, type EventKind } from '../../../backend/supabase/functions/_shared/context';
import { colorNames, subtypeCode, subtypeNames } from '../../../backend/supabase/functions/_shared/domain';
import type {
  Category, Garment, HybridRanking, RankingRequest, WardrobeSnapshot,
} from '../../../backend/supabase/functions/_shared/domain';
import { supportedReasons } from '../../../backend/supabase/functions/_shared/outfitOrder';
import { favoriteScore, noveltyScore } from './personalization';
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

export async function fetchWeather(session: Session, provinceId: number, signal: AbortSignal) {
  if (!url || !key || !session.accessToken || Date.now() >= session.expiresAt) return null;
  const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/weather`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ provinceId }),
    signal,
  });
  if (!response.ok) return null;
  const data = await response.json();
  return isWeather(data) ? data : null;
}

function colorReason(garments: Garment[]) {
  const known = garments.map(({ color }) => (colorNames[color] ?? color).toLocaleLowerCase('tr'))
    .filter(color => color !== 'bilinmiyor' && color !== 'çok renkli');
  if (known.length < 2) {
    return garments.some(item => item.category === 'one_piece')
      ? 'Tek parça, kombinin temelini oluşturuyor.' : 'Üst ve alt parçayı birlikte giyebilirsin.';
  }
  const palette = new Set(known);
  if (palette.size === 1) return 'Aynı rengin tekrarı görünümü sade tutuyor.';
  const accents = [...palette].filter(color => !neutrals.has(color));
  if (!accents.length) return 'Nötr tonlar sade bir bütünlük sağlıyor.';
  if (accents.length === 1) return 'Nötr tonlar diğer rengi öne çıkarıyor.';
  return 'Farklı renkler kombine hareket katıyor.';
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

type Preferences = {
  season?: HybridRanking['season'];
  personalization?: { favoriteOutfits: Garment[][]; recent: string[] };
};

export async function recommendOutfits(session: Session, snapshot: WardrobeSnapshot,
  anchorId: string | undefined, signal: AbortSignal, context: Context = {},
  { season, personalization }: Preferences = {}): Promise<Recommendation> {
  const signals = personalization && ((items: Garment[]) => ({
    favorite: favoriteScore(items, personalization.favoriteOutfits),
    novelty: noveltyScore(items, personalization.recent),
  }));
  const { candidates, missing } = buildCandidates(snapshot.garments, anchorId, { context, season, signals });
  if (missing.length) return { status: 'missing', missing };
  if (!candidates.length) return { status: 'stale' };
  if (!session.accessToken || Date.now() >= session.expiresAt) throw new Error();

  // Codes are local to this request. Only the wardrobe supplies garments and photo paths.
  const byId = new Map(snapshot.garments.map(item => [item.id, item]));
  const ordered = candidates.map(({ code, garmentIds }) => ({
    code, garments: garmentIds.map(id => byId.get(id)!),
  }));
  const body: RankingRequest = { rankingVersion: 2, version: snapshot.version, candidates, season };
  if (signals) body.signalsByCode = Object.fromEntries(ordered.map(({ code, garments }) => [code, signals(garments)]));
  const { event, style, weather } = context;
  if (event || style || weather) {
    body.context = { event, style, weather: weather && { tempC: weather.tempC, rain: weather.rain } };
  }
  // Some transports don't settle fetch or response.json() when the request is aborted.
  const aborted = new Promise<null>(resolve => {
    signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const response = await Promise.race([requestRanking(session, body, signal), aborted]).catch(() => null);
  if (response?.error) return { status: response.error };
  const ranking = response?.ranking;

  const remaining = new Map(ordered.map(row => [row.code, row.garments]));
  const outfits: Outfit[] = [];
  const results = ranking?.status === 'ready' && Array.isArray(ranking.results) ? ranking.results : [];
  const limit = Math.min(3, ordered.length);
  for (const row of results) {
    const garments = remaining.get(row?.code);
    if (!garments || !supportedReasons(garments).includes(row.reason)) continue;
    remaining.delete(row.code);
    outfits.push({ code: row.code, reason: row.reason, garments });
    if (outfits.length === limit) return { status: 'ready', outfits };
  }

  const basic = ordered.slice(0, limit).map(({ code, garments }) => {
    const reason = colorReason(garments);
    if (!context.event || priority(garments, { event: context.event })[0] <= 0) return { code, garments, reason };
    const labels = garments.flatMap(item => item.subtype && priority([item], { event: context.event })[0] > 0
      ? [subtypeNames[subtypeCode(item.subtype)]] : []);
    const event = context.event === 'daily' ? 'günlük kullanım' : eventNames[context.event].toLocaleLowerCase('tr');
    return { code, garments, reason: `${labels.join(' ve ')} ${event} için uygun. ${reason}` };
  });
  return { status: ranking?.status === 'rate_limited' ? 'rate_limited' : 'basic', outfits: basic };
}
