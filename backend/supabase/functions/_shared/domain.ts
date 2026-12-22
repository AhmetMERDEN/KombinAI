export const categories = [
  'top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory',
] as const;

export const colors = [
  'black', 'white', 'gray', 'beige', 'brown', 'blue', 'green',
  'red', 'orange', 'yellow', 'purple', 'pink', 'multicolor', 'unknown',
] as const;

export type Category = typeof categories[number];
export type Color = typeof colors[number];

export const subtypes = {
  top: ['tshirt', 'shirt', 'blouse', 'sweater', 'hoodie'],
  bottom: ['trousers', 'jeans', 'shorts', 'skirt'],
  one_piece: ['dress', 'jumpsuit'],
  outerwear: ['jacket', 'coat', 'trench_coat'],
  footwear: ['sneakers', 'boots', 'sandals', 'heels'],
  accessory: ['bag', 'belt', 'jewelry', 'hat', 'scarf'],
} as const satisfies Record<Category, readonly string[]>;

export type GarmentLabels = {
  [C in Category]: {
    category: C;
    color: Color;
    subtype: typeof subtypes[C][number] | null;
    name: string;
  };
}[Category];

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
  return isCategory(category) && colors.some(item => item === color) &&
    (subtype === null || subtypes[category].some(item => item === subtype));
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
