import { compatibility } from '../../../../backend/supabase/functions/_shared/compatibility';
import type { Category, Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { outfitKey } from '../personalization';

type Compare = (a: Garment[], b: Garment[]) => number;
export const byCompatibility: Compare = (a, b) => compatibility(b) - compatibility(a);

type Variant = { base: string; items: Garment[]; ids: string };

export function exhaustiveTop3(garments: readonly Garment[], anchorId: string | undefined, compare: Compare) {
  const category = (kind: Category) => garments.filter(g => g.category === kind);
  const bottoms = category('bottom');
  const bases = [
    ...category('one_piece').map(g => [g]),
    ...category('top').flatMap(top => bottoms.map(bottom => [top, bottom])),
  ];
  const shoes = category('footwear');
  const footwear = shoes.length ? shoes.map(g => [g]) : [[]];
  const coats = [[], ...category('outerwear').map(g => [g])];
  const accessories = [[], ...category('accessory').map(g => [g])];

  function order(a: Variant, b: Variant, usage: Map<string, number>) {
    return compare(a.items, b.items)
      || (usage.get(a.base) ?? 0) - (usage.get(b.base) ?? 0)
      || (a.ids < b.ids ? -1 : a.ids > b.ids ? 1 : 0);
  }

  const usage = new Map<string, number>();
  const best = new Map<string, Variant>();
  let count = 0;
  for (const base of bases) {
    const baseKey = outfitKey(base);
    for (const shoe of footwear) {
      for (const coat of coats) {
        const core = [...base, ...shoe, ...coat];
        const key = outfitKey(core);
        for (const accessory of accessories) {
          const items = [...core, ...accessory];
          if (anchorId !== undefined && !items.some(g => g.id === anchorId)) continue;
          count++;
          const variant = { base: baseKey, items, ids: items.map(g => g.id).sort().join('|') };
          const previous = best.get(key);
          if (!previous || order(variant, previous, usage) < 0) best.set(key, variant);
        }
      }
    }
  }

  // Her seçimden sonra eşit puanlı temellerin temsil sayısı değişebilir.
  const top: Garment[][] = [];
  while (top.length < 3 && best.size) {
    const winner = [...best.values()].reduce((a, b) => order(a, b, usage) <= 0 ? a : b);
    top.push(winner.items);
    usage.set(winner.base, (usage.get(winner.base) ?? 0) + 1);
    best.delete(outfitKey(winner.items));
  }
  return { count, top };
}

export function recall(reference: string[], shortlist: string[]) {
  if (!reference.length) return null;
  const found = new Set(shortlist);
  return reference.filter(key => found.has(key)).length / reference.length;
}

export function summarize(ratios: (number | null)[]) {
  const valid = ratios.filter(value => value !== null);
  return {
    mean: valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null,
    empty: ratios.length - valid.length,
  };
}
