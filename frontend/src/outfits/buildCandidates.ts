import type { Category, Garment, OutfitCandidate } from '../../../backend/supabase/functions/_shared/domain';

const maxCandidates = 24;
const maxPerBase = 4;

// Her turda uzun listeyi bir kez dolaş, kısa listedeki eşleşmeleri bir kaydır.
function pairings(left: string[], right: string[]): string[][] {
  const pairs: string[][] = [];
  const width = Math.max(left.length, right.length);
  for (let shift = 0; shift < Math.min(left.length, right.length); shift++) {
    for (let i = 0; i < width; i++) {
      const pair = left.length >= right.length
        ? [left[i], right[(i + shift) % right.length]]
        : [left[(i + shift) % left.length], right[i]];
      pairs.push(pair);
      if (pairs.length === maxCandidates) return pairs;
    }
  }
  return pairs;
}

export function buildCandidates(garments: readonly Garment[], anchorId?: string): {
  candidates: OutfitCandidate[];
  missing: Category[];
} {
  const anchor = garments.find(item => item.id === anchorId);
  if (anchorId !== undefined && !anchor) return { candidates: [], missing: [] };

  const ids: Record<Category, string[]> = {
    top: [], bottom: [], one_piece: [], outerwear: [], footwear: [], accessory: [],
  };
  for (const { id, category } of garments) {
    if (category !== anchor?.category || id === anchorId) ids[category].push(id);
  }

  const pairs = anchor?.category === 'one_piece' ? [] : pairings(ids.top, ids.bottom);
  const singles = anchor?.category === 'top' || anchor?.category === 'bottom' ? [] : ids.one_piece;
  const bases: string[][] = [];
  for (let i = 0; i < Math.max(pairs.length, singles.length) && bases.length < maxCandidates; i++) {
    if (pairs[i]) bases.push(pairs[i]);
    if (singles[i]) bases.push([singles[i]]);
  }

  if (!bases.length) {
    const missing: Category[] = [];
    if (!ids.top.length) missing.push('top');
    if (!ids.bottom.length) missing.push('bottom');
    if (missing.length === 2) missing.push('one_piece');
    return { candidates: [], missing };
  }

  const extras = pairings(ids.outerwear, ids.footwear);
  if (!extras.length) {
    for (const id of [...ids.outerwear, ...ids.footwear].slice(0, maxCandidates)) extras.push([id]);
    if (!extras.length) extras.push([]);
  }

  const candidates: OutfitCandidate[] = [];
  for (let round = 0; round < Math.min(maxPerBase, extras.length); round++) {
    for (const [index, base] of bases.entries()) {
      const garmentIds = [...base, ...extras[(index + round) % extras.length]];
      if (ids.accessory.length) garmentIds.push(ids.accessory[candidates.length % ids.accessory.length]);
      candidates.push({ code: `C${candidates.length + 1}`, garmentIds });
      if (candidates.length === maxCandidates) return { candidates, missing: [] };
    }
  }
  return { candidates, missing: [] };
}
