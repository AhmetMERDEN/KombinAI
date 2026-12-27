import { colorScore, neutrals } from './compatibility.ts';
import { colorNames, subtypeCode, type GarmentLabels } from './domain.ts';

const preferences = {
  daily: { top: 'tshirt', bottom: 'jeans' },
  work: { top: 'shirt', bottom: 'trousers' },
  school: { top: 'hoodie', bottom: 'jeans' },
  occasion: { top: 'blouse', bottom: 'trousers', one_piece: 'dress' },
};

export type EventKind = keyof typeof preferences;
export type Style = 'simple' | 'sport' | 'classic';
export type Weather = { tempC: number; rain: boolean };
export type Context = { event?: EventKind; style?: Style; weather?: Weather };

export function isWeather(value: unknown): value is Weather {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).length === 2 && 'tempC' in value && 'rain' in value &&
    typeof value.tempC === 'number' && value.tempC >= -90 && value.tempC <= 60 &&
    typeof value.rain === 'boolean';
}

export function isStyle(value: unknown): value is Style {
  return value === 'simple' || value === 'sport' || value === 'classic';
}

export function isContext(value: unknown): value is Context {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).every(key => key === 'event' || key === 'style' || key === 'weather') &&
    (!('weather' in value) || isWeather(value.weather)) &&
    (!('event' in value) || (typeof value.event === 'string' && Object.hasOwn(preferences, value.event))) &&
    (!('style' in value) || isStyle(value.style));
}

type Item = Pick<GarmentLabels, 'category' | 'color'> & Partial<Pick<GarmentLabels, 'subtype'>>;

export function weatherScore(item: Item, weather: Weather) {
  const code = item.subtype && subtypeCode(item.subtype);
  if (item.category === 'outerwear') {
    if (weather.tempC >= 25) return -1;
    if (weather.tempC < 10 && code === 'coat') return 1;
  }
  if (weather.rain && item.category === 'footwear') {
    if (code === 'boots' || code === 'sneakers') return 1;
    if (code === 'sandals') return -1;
  }
  return 0;
}

export function rankingScores(items: readonly Item[], ctx: Context) {
  const matches = priority(items, ctx);
  const climate = ctx.weather ? matches.shift()! : 0;
  return { climate, event: matches[0] ?? 0, style: matches[1] ?? 0, color: colorScore(items) };
}

type Scores = ReturnType<typeof rankingScores>;

export function compareScores(a: Scores, b: Scores) {
  return b.climate - a.climate || b.event - a.event || b.style - a.style || b.color - a.color;
}

export function priority(items: readonly Item[], ctx: Context): number[] {
  if (!ctx.event && !ctx.style && !ctx.weather) return [];
  let climate = 0;
  const preferred: Partial<Record<Item['category'], string>> = ctx.event ? preferences[ctx.event] : {};
  let event = 0;
  let style = 0;
  for (const item of items) {
    const { category, subtype, color } = item;
    if (ctx.weather) climate += weatherScore(item, ctx.weather);
    const code = subtype && subtypeCode(subtype);
    if (code && preferred[category] === code) event++;
    if (ctx.style === 'simple' && neutrals.has((colorNames[color] ?? color).toLocaleLowerCase('tr'))) style++;
    if (ctx.style === 'sport' && (code === 'hoodie' || code === 'sneakers')) style++;
    if (ctx.style === 'classic' && (code === 'shirt' || code === 'trousers')) style++;
  }
  if (ctx.weather) return [climate, event, style];
  return ctx.style ? [event, style] : [event];
}
