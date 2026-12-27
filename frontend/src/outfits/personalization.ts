import { colorCode, type Garment, subtypeCode } from '../../../backend/supabase/functions/_shared/domain';

export function outfitKey(items: Garment[]): string {
  return items.filter(item => item.category !== 'accessory').map(item => item.id).sort().join('|');
}

export function recentOutfits(recent: string[], shown: string[]): string[] {
  return [...recent, ...shown].slice(-10);
}

export function noveltyScore(items: Garment[], recent: string[]): number {
  if (!recent.length) return 50;
  return recent.includes(outfitKey(items)) ? 0 : 100;
}

function attributes(item: Garment) {
  const color = colorCode(item.color);
  return [
    color === 'unknown' || color === 'multicolor' ? undefined : color,
    item.subtype ? subtypeCode(item.subtype) : undefined,
    item.features?.style,
  ];
}

export function favoriteScore(items: Garment[], favorites: Garment[][]): number {
  if (!items.length || !favorites.length) return 50;
  const outfits = favorites.map(outfit => outfit.map(attributes));
  let total = 0;
  let count = 0;
  for (const item of items) {
    attributes(item).forEach((value, index) => {
      if (!value) return;
      const known = outfits.filter(outfit => outfit.some(piece => piece[index]));
      if (!known.length) return;
      total += known.filter(outfit => outfit.some(piece => piece[index] === value)).length / known.length;
      count++;
    });
  }
  return count ? Math.round((total / count + Number.EPSILON) * 100) : 50;
}
