import { colorNames, type Garment } from './domain.ts';

export type Signals = { favorite?: number; novelty?: number };

export const neutrals = new Set(['siyah', 'beyaz', 'gri', 'bej', 'kahverengi']);
const nearby = ['mavi yeşil', 'mavi mor', 'sarı yeşil', 'sarı turuncu',
  'kırmızı turuncu', 'kırmızı pembe', 'mor pembe'];
const complementary = ['mavi turuncu', 'kırmızı yeşil', 'mor sarı'];

const normalizedColors = new Map<string, string>();
for (const entry of Object.entries(colorNames)) {
  normalizedColors.set(entry[0], entry[1].toLocaleLowerCase('tr'));
}

export function colorScore(items: readonly Pick<Garment, 'color'>[], hasFeatures = false) {
  const known = items.map(({ color }) => normalizedColors.get(color) ?? color.toLocaleLowerCase('tr'))
    .filter(color => color !== 'bilinmiyor' && color !== 'çok renkli');
  if (known.length < 2) return 50;
  const palette = new Set(known);
  if (palette.size === 1) return 100;
  const accents = [...palette].filter(color => !neutrals.has(color));
  if (accents.length <= 1) return 85;
  // Preserve ties in the original color-only ranking.
  if (hasFeatures && accents.length === 2) {
    const key = accents.sort().join(' ');
    if (nearby.includes(key) || complementary.includes(key)) return 75;
  }
  return 65;
}

function average(scores: number[]) {
  return scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 50;
}

function signal(value = 50) {
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : 50;
}

function surfaceScore(a: string, b: string, plain: string) {
  if (a === plain || b === plain) return 100;
  return a === b ? 50 : 0;
}

function fitScore(a: string, b: string) {
  const wideA = a === 'loose' || a === 'oversized';
  const wideB = b === 'loose' || b === 'oversized';
  if (wideA !== wideB) return 100;
  return wideA ? 0 : 50;
}

export function compatibility(items: readonly Pick<Garment, 'category' | 'color' | 'features'>[], signals: Signals = {}): number {
  const styles: number[] = [];
  const surfaces: number[] = [];
  const fits: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const a = items[i].features;
    if (!a) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j].features;
      if (!b) continue;
      if (a.style && b.style) styles.push(a.style === b.style ? 100 : 0);
      if (a.pattern && b.pattern) surfaces.push(surfaceScore(a.pattern, b.pattern, 'solid'));
      if (a.texture && b.texture) surfaces.push(surfaceScore(a.texture, b.texture, 'smooth'));
      if (a.fabricLook && b.fabricLook) {
        const fabrics = [a.fabricLook, b.fabricLook];
        const contrast = fabrics.includes('denim') && fabrics.includes('knit');
        surfaces.push(contrast || a.fabricLook === b.fabricLook ? 100 : 50);
      }
      const left = items[i].category;
      const right = items[j].category;
      const topBottom = (left === 'top' && right === 'bottom') || (left === 'bottom' && right === 'top');
      if (topBottom && a.fit && b.fit) fits.push(fitScore(a.fit, b.fit));
    }
  }
  const hasFeatures = styles.length + surfaces.length + fits.length > 0;
  return 40 * colorScore(items, hasFeatures) + 20 * average(styles) + 15 * average(surfaces)
    + 10 * average(fits) + 10 * signal(signals.favorite) + 5 * signal(signals.novelty);
}
