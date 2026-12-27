import { compatibility, type Signals } from './compatibility.ts';
import { priority, type Context } from './context.ts';
import type { Garment } from './domain.ts';

export function scoreOutfit(items: Garment[], context: Context, signals?: Signals) {
  const ranks = priority(items, context);
  const climate = context.weather ? ranks.shift()! : 0;
  return {
    items, climate, event: ranks[0] ?? 0, style: ranks[1] ?? 0, score: compatibility(items, signals),
    ids: items.map(item => item.id).sort().join('|'),
  };
}

export type ScoredOutfit = ReturnType<typeof scoreOutfit> & { usage?: number };

export function compareOutfits(a: ScoredOutfit, b: ScoredOutfit) {
  return b.climate - a.climate || b.event - a.event || b.style - a.style ||
    b.score - a.score || (a.usage ?? 0) - (b.usage ?? 0) ||
    (a.ids < b.ids ? -1 : a.ids > b.ids ? 1 : 0);
}
