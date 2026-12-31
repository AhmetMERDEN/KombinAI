import { classifyShape, height, silhouette, width } from './liveCategory';

const warnings = [
  ['fresh', 'Görüntü bekleniyor', '…'],
  ['light', 'Işığı düzenleyin', '☀'],
  ['full', 'Kıyafetin tamamını çerçeveye alın', '⊞'],
  ['single', 'Tek bir kıyafeti gösterin', '①'],
  ['still', 'Telefonu sabit tutun', '≈'],
  ['sharp', 'Netliği kontrol edin', '◎'],
  ['aligned', 'Çerçeveyi hizalayın', '⊕'],
  ['stable', 'Kıyafeti şablona yerleştirin', '◇'],
] as const;

type Signals = Record<typeof warnings[number][0], boolean>;

export function assess(signals: Signals) {
  const warning = warnings.find(([key]) => signals[key] !== true);
  return { ready: !warning, hint: warning?.[1] ?? 'Çekime hazır' };
}

export function hintIcon(hint: string) {
  return warnings.find(([, text]) => text === hint)?.[2] ?? '✓';
}

// Input is a validated 48 × 64 luma grid. Compare adjacent pixels for focus
// and successive grids for motion, without retaining camera images.
export function measure(gray: number[], previous: number[] | null) {
  const shape = silhouette(gray);
  let sum = 0, change = 0, edges = 0, border = 0, center = 0;
  let min = 255, max = 0;
  for (let i = 0; i < gray.length; i++) {
    const x = i % width, y = Math.floor(i / width);
    const v = gray[i];
    sum += v;
    if (previous) change += Math.abs(v - previous[i]);
    if (x && Math.abs(v - gray[i - 1]) >= 40) edges++;
    if (y && Math.abs(v - gray[i - width]) >= 40) edges++;
    if (!x || !y || x === width - 1 || y === height - 1) {
      border += v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    if (x >= 12 && x < 36 && y >= 16 && y < 48) center += v;
  }
  const mean = sum / gray.length;
  const background = border / (2 * (width + height) - 4);
  const backlit = background >= 240 && center / (24 * 32) < 65;
  return {
    category: shape && classifyShape(shape),
    light: mean >= 50 && mean <= 235 && !backlit,
    sharp: edges >= 60,
    still: previous !== null && change / gray.length <= 8,
    single: !!shape,
    full: max - min <= 64 && (!shape || (shape.first > 1 && shape.last < height - 2 &&
      shape.left > 1 && shape.right < width - 2)),
    centered: !!shape && Math.abs(shape.left + shape.right - (width - 1)) <= 6 &&
      Math.abs(shape.first + shape.last - (height - 1)) <= 8,
  };
}
