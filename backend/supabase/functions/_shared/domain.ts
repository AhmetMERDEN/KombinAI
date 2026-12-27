import type { Context } from './context.ts';
import type { Signals } from './compatibility.ts';

export const categories = [
  'top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory',
] as const;

export const colors = [
  'black', 'white', 'gray', 'beige', 'brown', 'blue', 'green',
  'red', 'orange', 'yellow', 'purple', 'pink', 'multicolor', 'unknown',
] as const;

export type Category = typeof categories[number];
export type Color = string;

export const colorNames: Record<Color, string> = {
  black: 'Siyah', white: 'Beyaz', gray: 'Gri', beige: 'Bej', brown: 'Kahverengi', blue: 'Mavi',
  green: 'Yeşil', red: 'Kırmızı', orange: 'Turuncu', yellow: 'Sarı', purple: 'Mor', pink: 'Pembe',
  multicolor: 'Çok renkli', unknown: 'Bilinmiyor',
};

export const subtypes = {
  top: ['tshirt', 'shirt', 'blouse', 'sweater', 'hoodie'],
  bottom: ['trousers', 'jeans', 'shorts', 'skirt'],
  one_piece: ['dress', 'jumpsuit'],
  outerwear: ['jacket', 'coat', 'trench_coat'],
  footwear: ['sneakers', 'boots', 'sandals', 'heels'],
  accessory: ['bag', 'belt', 'jewelry', 'hat', 'scarf'],
} as const satisfies Record<Category, readonly string[]>;

export const subtypeNames: Record<string, string> = {
  tshirt: 'Tişört', shirt: 'Gömlek', blouse: 'Bluz', sweater: 'Kazak', hoodie: 'Kapüşonlu sweatshirt',
  trousers: 'Pantolon', jeans: 'Kot pantolon', shorts: 'Şort', skirt: 'Etek', dress: 'Elbise',
  jumpsuit: 'Tulum', jacket: 'Ceket', coat: 'Kaban', trench_coat: 'Trençkot', sneakers: 'Spor ayakkabı',
  boots: 'Bot', sandals: 'Sandalet', heels: 'Topuklu ayakkabı', bag: 'Çanta', belt: 'Kemer',
  jewelry: 'Takı', hat: 'Şapka', scarf: 'Atkı',
};

function labelCode(names: Record<string, string>, label: string) {
  return Object.keys(names).find(code => names[code].toLocaleLowerCase('tr') === label.toLocaleLowerCase('tr')) ?? label;
}

export const colorCode = (label: string) => labelCode(colorNames, label);
export const subtypeCode = (label: string) => labelCode(subtypeNames, label);

export const featureNames = {
  fabricLook: { knit: 'Örgü', denim: 'Denim', leather: 'Deri', suede: 'Süet', satin: 'Saten', woven: 'Dokuma' },
  texture: { smooth: 'Pürüzsüz', textured: 'Dokulu', ribbed: 'Fitilli', fuzzy: 'Tüylü' },
  pattern: { solid: 'Düz', striped: 'Çizgili', checked: 'Kareli', floral: 'Çiçekli',
    dotted: 'Puantiyeli', graphic: 'Baskılı', animal: 'Hayvan desenli' },
  fit: { slim: 'Dar', regular: 'Normal', loose: 'Bol', oversized: 'Oversize' },
  style: { casual: 'Günlük', classic: 'Klasik', sport: 'Spor', formal: 'Resmî', street: 'Sokak' },
  seasons: { spring: 'İlkbahar', summer: 'Yaz', fall: 'Sonbahar', winter: 'Kış' },
} as const;

export type GarmentFeatures = {
  [K in Exclude<keyof typeof featureNames, 'seasons'>]?: keyof typeof featureNames[K];
} & { seasons?: (keyof typeof featureNames.seasons)[] };

export function validFeatures(category: Category, features: unknown): features is GarmentFeatures {
  if (!features || typeof features !== 'object' || Array.isArray(features)) return false;
  return Object.keys(features).every(key => {
    const value = (features as Record<string, unknown>)[key];
    if (!Object.hasOwn(featureNames, key)) return false;
    if (key === 'fit' && (category === 'footwear' || category === 'accessory')) return false;
    if (key === 'seasons') {
      return Array.isArray(value) && value.length <= 4 && new Set(value).size === value.length &&
        value.every(season => typeof season === 'string' && Object.hasOwn(featureNames.seasons, season));
    }
    return typeof value === 'string' && Object.hasOwn(featureNames[key as keyof typeof featureNames], value);
  });
}

export type GarmentLabels = {
  features?: GarmentFeatures;
  category: Category;
  color: Color;
  subtype: string | null;
  name: string;
};

// Capitalized display labels coexist with legacy lowercase codes.
function isDisplayLabel(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 60 &&
    /^[A-ZÇĞİÖŞÜÂÎÛ][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]*(?:[ -][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]+)*$/u.test(value);
}

export function validAttributes(category: unknown, color: unknown, subtype: unknown, features?: unknown) {
  return isCategory(category) && (features === undefined || validFeatures(category, features)) &&
    (colors.some(c => c === color) || isDisplayLabel(color)) &&
    (subtype === null || subtypes[category].some(t => t === subtype) || isDisplayLabel(subtype));
}

export type PhotoAnalysis =
  | { status: 'ready'; labels: GarmentLabels }
  | { status: 'invalid_category' | 'needs_retake' | 'retryable' | 'rate_limited' };

export function isCategory(value: unknown): value is Category {
  return categories.some(category => category === value);
}

type UnclearPhoto = { name: string; category: null; color: 'unknown'; subtype: null };

export function isAnalysisOutput(value: unknown): value is GarmentLabels | UnclearPhoto {
  if (!value || typeof value !== 'object') return false;
  if (Object.keys(value).length !== (Object.hasOwn(value, 'features') ? 5 : 4)) return false;
  const { name, category, color, subtype, features } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.length > 60 || name !== name.trim() ||
      !/^[\p{L}][\p{L}\p{M}0-9 '’-]*$/u.test(name)) return false;
  if (category === null) return features === undefined && color === 'unknown' && subtype === null;
  return validAttributes(category, color, subtype, features);
}

export type Garment = GarmentLabels & {
  id: string;
  photoPath: string;
  updatedAt: string;
};

export type WardrobeSnapshot = {
  version: string;
  garments: Garment[];
};

export type OutfitCandidate = {
  code: string;
  garmentIds: string[];
};

export type HybridRanking = {
  rankingVersion: 2;
  season?: keyof typeof featureNames.seasons;
  signalsByCode?: Record<string, Signals>;
};
export type RankingRequest = { version: string; candidates: OutfitCandidate[]; context?: Context } &
  (HybridRanking | { rankingVersion?: never });
export type RankedCandidate = { code: string; reason: string };
export type OutfitRanking =
  | { status: 'ready'; results: RankedCandidate[] }
  | { status: 'fallback' | 'rate_limited' };
