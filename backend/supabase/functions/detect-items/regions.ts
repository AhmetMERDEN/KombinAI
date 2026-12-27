import { decode } from '../clean-photo/clean.ts';

export type Region = { x: number; y: number; width: number; height: number };
type Candidate = Region & { confidence: number };

export function boundedRegions(candidates: Candidate[]): Region[] {
  const result: Region[] = [];
  const ranked = candidates.filter(box => Number.isFinite(box.confidence) && box.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence);
  for (const { x, y, width, height } of ranked) {
    if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 ||
        width <= 0 || height <= 0 || x + width > 1 || y + height > 1) continue;
    if (result.some(b => b.x === x && b.y === y && b.width === width && b.height === height)) continue;
    result.push({ x, y, width, height });
    if (result.length === 5) break;
  }
  return result;
}

export async function detectRegions(jpeg: Uint8Array, signal: AbortSignal): Promise<Region[]> {
  signal.throwIfAborted();
  const { width, height, data } = decode(jpeg);
  const size = width * height;
  const queue = new Uint32Array(size);
  const candidates: Candidate[] = [];
  const [red, green, blue] = data;

  // Mark foreground in the alpha channel. A clean border is required for a reliable backdrop.
  for (let p = 0; p < size; p++) {
    const i = p * 4;
    const contrast = Math.max(Math.abs(data[i] - red), Math.abs(data[i + 1] - green),
      Math.abs(data[i + 2] - blue));
    data[i + 3] = contrast > 32 ? contrast : 0;
    if (contrast > 32 && (p < width || p >= size - width || p % width === 0 || p % width === width - 1)) {
      return [];
    }
  }

  let count = 0;
  let contrastSum = 0;
  function visit(p: number) {
    const offset = p * 4 + 3;
    if (!data[offset]) return;
    contrastSum += data[offset];
    data[offset] = 0;
    queue[count++] = p;
  }

  for (let start = 0; start < size; start++) {
    if (!data[start * 4 + 3]) continue;
    count = contrastSum = 0;
    visit(start);
    let left = width, right = 0, top = height, bottom = 0;
    for (let head = 0; head < count; head++) {
      if (head && head % 131072 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
      }
      const p = queue[head];
      const x = p % width, y = Math.floor(p / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      // Border pixels are background, so all four neighbours exist.
      visit(p - 1);
      visit(p + 1);
      visit(p - width);
      visit(p + width);
    }
    if (count < size * 0.01) continue;
    const w = right - left + 1, h = bottom - top + 1;
    // Mean contrast weighted by the fraction of the box covered by the item.
    candidates.push({
      x: left / width, y: top / height, width: w / width, height: h / height,
      confidence: contrastSum / (255 * w * h),
    });
  }
  signal.throwIfAborted();
  return boundedRegions(candidates);
}
