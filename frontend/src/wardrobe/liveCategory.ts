import type { Category } from '../../../backend/supabase/functions/_shared/domain';

export function chooseTemplate(manual: Category | null, stable: Category | null): Category | null {
  return manual ?? stable;
}

export const width = 48;
export const height = 64;

export function isValidFrame(gray: number[]) {
  return gray.length === width * height && gray.every(v => Number.isInteger(v) && v >= 0 && v <= 255);
}

// Conservative silhouette rules for a single centered garment on a plain background.
export function classifyFrame(gray: number[]): Category | null {
  const shape = silhouette(gray);
  return shape ? classifyShape(shape) : null;
}

export function silhouette(gray: number[]) {
  if (!isValidFrame(gray)) return null;
  const border = gray.filter((_, i) => i < width || i >= gray.length - width ||
    i % width === 0 || i % width === width - 1);
  const background = border.reduce((a, b) => a + b) / border.length;
  if (border.some(v => Math.abs(v - background) > 32)) return null;

  const mask = gray.map(v => Math.abs(v - background) >= 45);
  let product: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const component = [i];
    mask[i] = false;
    for (const pixel of component) {
      for (const neighbor of [pixel - 1, pixel + 1, pixel - width, pixel + width]) {
        if (!mask[neighbor]) continue;
        mask[neighbor] = false;
        component.push(neighbor);
      }
    }
    if (component.length < 24) continue;
    if (product.length) return null;
    product = component;
  }
  if (product.length < 400) return null;

  const rows = Array.from({ length: height }, () => Array<boolean>(width).fill(false));
  let first = height, last = 0, left = width, right = 0;
  for (const pixel of product) {
    const y = Math.floor(pixel / width), x = pixel % width;
    rows[y][x] = true;
    first = Math.min(first, y);
    last = Math.max(last, y);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return { rows, first, last, left, right };
}

export function classifyShape({ rows, first, last, left, right }: NonNullable<ReturnType<typeof silhouette>>): Category | null {
  const length = last - first + 1;
  if (length < 28 || right - left < 15 || Math.abs(left + right - 47) > 6) return null;

  // Count solid runs across shoulders, waist and hem. Reject ambiguous profiles.
  function band(from: number, to: number, runs: number) {
    const slice = rows.slice(first + Math.floor(from * length), first + Math.floor(to * length));
    const sizes = slice.filter(row => row.filter((v, x) => v && !row[x - 1]).length === runs)
      .map(row => row.lastIndexOf(true) - row.indexOf(true) + 1);
    return sizes.length >= slice.length * 0.8 ? sizes.reduce((a, b) => a + b) / sizes.length : 0;
  }
  const shoulders = band(0.08, 0.22, 1);
  if (!shoulders) return null;
  if (band(0.48, 0.9, 2) && length > shoulders * 1.3) return 'bottom';
  const hem = band(0.8, 0.95, 1);
  if (!hem) return null;
  if (band(0.32, 0.69, 3) && shoulders > hem * 1.3) return 'outerwear';
  const waist = band(0.37, 0.52, 1);
  if (!waist) return null;
  if (shoulders > waist * 1.35 && Math.abs(hem - waist) < waist * 0.2) return 'top';
  if (hem > waist * 1.45 && shoulders > waist * 1.1 && length > hem * 1.2) return 'one_piece';
  return null;
}
