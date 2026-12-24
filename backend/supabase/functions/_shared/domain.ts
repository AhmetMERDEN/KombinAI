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

export type GarmentLabels = {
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

export function validAttributes(category: unknown, color: unknown, subtype: unknown) {
  return isCategory(category) && (colors.some(c => c === color) || isDisplayLabel(color)) &&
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
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false;
  const { name, category, color, subtype } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.length > 60 || name !== name.trim() ||
      !/^[\p{L}][\p{L}\p{M}0-9 '’-]*$/u.test(name)) return false;
  if (category === null) return color === 'unknown' && subtype === null;
  return validAttributes(category, color, subtype);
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

export type RankingRequest = { version: string; candidates: OutfitCandidate[] };
export type RankedCandidate = { code: string; reason: string };
export type OutfitRanking =
  | { status: 'ready'; results: RankedCandidate[] }
  | { status: 'fallback' | 'rate_limited' };
