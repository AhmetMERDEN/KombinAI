import { compatibility, type Signals } from './compatibility.ts';
import { priority, type Context } from './context.ts';
import type { Garment, HybridRanking } from './domain.ts';

export type RankingItem = Pick<Garment, 'id' | 'category' | 'color' | 'subtype' | 'features'>;

export function scoreOutfit<T extends RankingItem>(items: T[], context: Context, signals?: Signals,
  season?: HybridRanking['season']) {
  const ranks = priority(items, context);
  let climate = context.weather ? ranks.shift()! : 0;
  if (!context.weather && season) {
    for (const { features } of items) {
      const seasons = features?.seasons;
      if (seasons?.length) climate += seasons.includes(season) ? 1 : -1;
    }
  }
  return {
    items, climate, event: ranks[0] ?? 0, style: ranks[1] ?? 0, score: compatibility(items, signals),
    ids: items.map(item => item.id).sort().join('|'),
  };
}

export type ScoredOutfit<T extends RankingItem = Garment> = ReturnType<typeof scoreOutfit<T>> &
  { usage?: number; modelOrder?: number };

export function comparePriority(a: ScoredOutfit<RankingItem>, b: ScoredOutfit<RankingItem>) {
  return b.climate - a.climate || b.event - a.event || b.style - a.style || b.score - a.score;
}

export function compareOutfits(a: ScoredOutfit<RankingItem>, b: ScoredOutfit<RankingItem>) {
  return comparePriority(a, b) || (a.usage ?? 0) - (b.usage ?? 0) ||
    (a.modelOrder ?? 0) - (b.modelOrder ?? 0) ||
    (a.ids < b.ids ? -1 : a.ids > b.ids ? 1 : 0);
}

export const onePieceReason = 'Tek parça günlük bir görünüm sunuyor.';
export const pairReason = 'Üst ve alt günlük kullanım için birbirini tamamlıyor.';

export function supportedReasons(items: RankingItem[]) {
  const supported = [items.some(item => item.category === 'one_piece') ? onePieceReason : pairReason];
  if (items.some(item => item.features?.pattern === 'solid')) supported.push('Düz desenli parça görünümü sadeleştiriyor.');
  if (items.some(item => item.category === 'outerwear')) supported.push('Dış giyim parçası kombine katman ekliyor.');
  if (items.some(item => item.category === 'footwear')) supported.push('Ayakkabı kombini tamamlıyor.');
  return supported;
}
