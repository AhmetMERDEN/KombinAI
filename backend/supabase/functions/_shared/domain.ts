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

export type Garment = GarmentLabels & {
  id: string;
  photoPath: string;
  updatedAt: string;
};

export type WardrobeSnapshot = {
  version: string;
  garments: Garment[];
};
