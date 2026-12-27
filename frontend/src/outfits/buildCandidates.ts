import type { Signals } from '../../../backend/supabase/functions/_shared/compatibility';
import type { Context } from '../../../backend/supabase/functions/_shared/context';
import type { Category, Garment, HybridRanking, OutfitCandidate } from '../../../backend/supabase/functions/_shared/domain';
import { compareOutfits, scoreOutfit, type ScoredOutfit } from '../../../backend/supabase/functions/_shared/outfitOrder';

const maxCandidates = 24;
const maxPerBase = 4;
const maxPartial = 8;

type Options = { context?: Context; season?: HybridRanking['season']; signals?: (items: Garment[]) => Signals };

function keepBest(list: ScoredOutfit[], candidate: ScoredOutfit, limit: number) {
  let i = list.length;
  while (i > 0 && compareOutfits(candidate, list[i - 1]) < 0) i--;
  if (i >= limit) return;
  list.splice(i, 0, candidate);
  if (list.length > limit) list.pop();
}

export function buildCandidates(garments: readonly Garment[], anchorId?: string,
  { context = {}, season, signals }: Options = {}): { candidates: OutfitCandidate[]; missing: Category[] } {
  const anchor = garments.find(item => item.id === anchorId);
  if (anchorId !== undefined && !anchor) return { candidates: [], missing: [] };

  const groups: Record<Category, Garment[]> = {
    top: [], bottom: [], one_piece: [], outerwear: [], footwear: [], accessory: [],
  };
  for (const item of garments) {
    if (item.category !== anchor?.category || item === anchor) groups[item.category].push(item);
  }

  const best: ScoredOutfit[] = [];
  const score = (items: Garment[]) => scoreOutfit(items, context, signals?.(items), season);

  function consider(base: Garment[]) {
    const fixed = anchor && !base.includes(anchor) ? [...base, anchor] : base;
    let partial = [score(fixed)];
    for (const category of ['footwear', 'outerwear'] as const) {
      if (category === anchor?.category || !groups[category].length) continue;
      const next: ScoredOutfit[] = [];
      for (const row of partial) {
        if (category === 'outerwear') keepBest(next, row, maxPartial);
        for (const item of groups[category]) {
          const items = [...row.items];
          // Sabit ek parça varsa da sıra temel, ayakkabı, dış giyim, aksesuar olarak kalır.
          const hasShoes = category === 'outerwear' && groups.footwear.length > 0;
          items.splice(hasShoes ? base.length + 1 : base.length, 0, item);
          keepBest(next, score(items), maxPartial);
        }
      }
      partial = next;
    }

    const variants: ScoredOutfit[] = [];
    for (const core of partial) {
      let winner = core;
      if (anchor?.category !== 'accessory') {
        for (const accessory of groups.accessory) {
          const option = score([...core.items, accessory]);
          if (compareOutfits(option, winner) < 0) winner = option;
        }
      }
      keepBest(variants, winner, maxPerBase);
    }
    // Temel içindeki sıra, bu aday seçilene kadar aynı temelden kaç aday seçileceğini verir.
    variants.forEach((row, usage) => keepBest(best, { ...row, usage }, maxCandidates));
  }

  if (anchor?.category !== 'one_piece') {
    for (const top of groups.top) {
      for (const bottom of groups.bottom) consider([top, bottom]);
    }
  }
  if (anchor?.category !== 'top' && anchor?.category !== 'bottom') {
    for (const dress of groups.one_piece) consider([dress]);
  }

  const missing: Category[] = [];
  if (!best.length) {
    if (!groups.top.length) missing.push('top');
    if (!groups.bottom.length) missing.push('bottom');
    if (missing.length === 2) missing.push('one_piece');
  }
  const candidates = best.map(({ items }, index) => ({
    code: `C${index + 1}`, garmentIds: items.map(item => item.id),
  }));
  return { candidates, missing };
}
