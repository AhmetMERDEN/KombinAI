import type { Category, Garment } from '../../../../backend/supabase/functions/_shared/domain';

export function pieces(category: Category, count: number, color = 'unknown'): Garment[] {
  return Array.from({ length: count }, (_, i) => {
    const id = category + String(i + 1).padStart(2, '0');
    return {
      id, category, color, name: id, subtype: null,
      photoPath: `test/${id}.jpg`, updatedAt: '2026-12-22T12:00:00Z',
    };
  });
}

const tops = pieces('top', 20, 'red');
const bottoms = pieces('bottom', 10, 'green');
tops[19].color = bottoms[9].color = 'blue';
const shoes = pieces('footwear', 5);
const coats = pieces('outerwear', 4, 'orange');
const dresses = pieces('one_piece', 3);
const bags = pieces('accessory', 2);
export const large = [...tops, ...bottoms, ...shoes, ...coats];
const mixed = [...tops.slice(0, 2), ...bottoms.slice(0, 2), ...dresses, ...shoes, ...coats, ...bags];
const late = pieces('top', 26, 'green');
late[25].color = 'red';

export const cases: { name: string; garments: Garment[]; anchorId?: string }[] = [
  { name: 'empty', garments: [] },
  { name: 'missing bottom', garments: tops },
  { name: 'deleted anchor', garments: mixed, anchorId: 'deleted' },
  { name: 'minimal pair', garments: [tops[0], bottoms[0]] },
  { name: 'single dress', garments: [dresses[0]] },
  { name: 'two dresses', garments: dresses.slice(0, 2) },
  { name: 'ties', garments: [...dresses, ...shoes] },
  { name: 'legacy labels', garments: [...tops.slice(17), ...bottoms.slice(7)] },
  { name: 'optional coats', garments: [dresses[0], ...coats] },
  { name: 'optional accessories', garments: [...dresses, ...bags] },
  { name: 'mixed bases', garments: mixed },
  ...['top02', 'bottom01', 'one_piece03', 'footwear05', 'outerwear04', 'accessory02']
    .map(anchorId => ({ name: 'fixed ' + anchorId, garments: mixed, anchorId })),
  { name: 'late strong pair', garments: [...late, ...pieces('bottom', 1, 'red')] },
  { name: 'large', garments: large },
  { name: 'many shoes', garments: [dresses[0], ...pieces('footwear', 30)] },
  { name: 'style', garments: [
    { ...tops[0], features: { style: 'sport' } },
    { ...bottoms[0], features: { style: 'classic' } },
    { ...bottoms[1], features: { style: 'sport' } },
  ] },
  { name: 'fit', garments: [
    { ...tops[0], features: { fit: 'loose' } },
    { ...bottoms[0], features: { fit: 'loose' } },
    { ...bottoms[1], features: { fit: 'slim' } },
  ] },
  { name: 'pattern', garments: [
    { ...tops[0], features: { pattern: 'checked' } },
    { ...bottoms[0], features: { pattern: 'striped' } },
    { ...bottoms[1], features: { pattern: 'solid' } },
  ] },
];
