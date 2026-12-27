import { neutrals } from './compatibility.ts';
import { colorNames, subtypeCode, type GarmentLabels } from './domain.ts';

const preferences = {
  daily: { top: 'tshirt', bottom: 'jeans' },
  work: { top: 'shirt', bottom: 'trousers' },
  school: { top: 'hoodie', bottom: 'jeans' },
  occasion: { top: 'blouse', bottom: 'trousers', one_piece: 'dress' },
};

export type EventKind = keyof typeof preferences;
export type Style = 'simple' | 'sport' | 'classic';
export type Context = { event?: EventKind; style?: Style };

export function isStyle(value: unknown): value is Style {
  return value === 'simple' || value === 'sport' || value === 'classic';
}

export function isContext(value: unknown): value is Context {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).every(key => key === 'event' || key === 'style') &&
    (!('event' in value) || (typeof value.event === 'string' && Object.hasOwn(preferences, value.event))) &&
    (!('style' in value) || isStyle(value.style));
}

type Item = Pick<GarmentLabels, 'category' | 'color'> & Partial<Pick<GarmentLabels, 'subtype'>>;

export function priority(items: readonly Item[], ctx: Context): number[] {
  if (!ctx.event && !ctx.style) return [];
  const preferred: Partial<Record<Item['category'], string>> = ctx.event ? preferences[ctx.event] : {};
  let event = 0;
  let style = 0;
  for (const { category, subtype, color } of items) {
    const code = subtype && subtypeCode(subtype);
    if (code && preferred[category] === code) event++;
    if (ctx.style === 'simple' && neutrals.has((colorNames[color] ?? color).toLocaleLowerCase('tr'))) style++;
    if (ctx.style === 'sport' && (code === 'hoodie' || code === 'sneakers')) style++;
    if (ctx.style === 'classic' && (code === 'shirt' || code === 'trousers')) style++;
  }
  return ctx.style ? [event, style] : [event];
}
