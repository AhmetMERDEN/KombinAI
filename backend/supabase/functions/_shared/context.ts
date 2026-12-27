import { subtypeCode, type GarmentLabels } from './domain.ts';

const preferences = {
  daily: { top: 'tshirt', bottom: 'jeans' },
  work: { top: 'shirt', bottom: 'trousers' },
  school: { top: 'hoodie', bottom: 'jeans' },
  occasion: { top: 'blouse', bottom: 'trousers', one_piece: 'dress' },
};

export type EventKind = keyof typeof preferences;
export type Context = { event?: EventKind };

export function isContext(value: unknown): value is Context {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 0 || (keys.length === 1 && 'event' in value &&
    typeof value.event === 'string' && Object.hasOwn(preferences, value.event));
}

type Item = Pick<GarmentLabels, 'category'> & Partial<Pick<GarmentLabels, 'subtype'>>;

export function priority(items: readonly Item[], ctx: Context): number[] {
  if (!ctx.event) return [];
  const preferred: Partial<Record<Item['category'], string>> = preferences[ctx.event];
  return [items.filter(({ category, subtype }) => subtype && preferred[category] === subtypeCode(subtype)).length];
}
