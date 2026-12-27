import type { Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { favoriteScore } from '../personalization';

const shirt: Garment = {
  id: '1', name: 'Gömlek', category: 'top', subtype: 'shirt', color: 'blue',
  features: { style: 'classic' }, updatedAt: 'now', photoPath: 'shirt.jpg',
};
const unknown: Garment = { ...shirt, color: 'unknown', subtype: null, features: {} };

test('sekiz nitelikten üçü beş favorinin üçünde görülünce 22,5 puanı yukarı yuvarlar', () => {
  const other: Garment = { ...shirt, color: 'red', subtype: 'hoodie', features: { style: 'sport' } };
  const different: Garment = { ...shirt, color: 'black', subtype: 'blouse', features: { style: 'street' } };
  expect(favoriteScore([shirt, other, { ...other, features: {} }],
    [[shirt], [shirt], [shirt], [different], [different]])).toBe(23);
});

test('boş ve karşılaştırılabilir niteliği olmayan veride nötr kalır', () => {
  expect(favoriteScore([], [[shirt]])).toBe(50);
  expect(favoriteScore([shirt], [])).toBe(50);
  expect(favoriteScore([unknown], [[shirt]])).toBe(50);
  expect(favoriteScore([shirt], [[unknown]])).toBe(50);
});

test('her favoride aynı niteliği bir kez sayar, etiketleri kodlarla eşler ve sonunda yuvarlar', () => {
  const other: Garment = { ...shirt, color: 'red', subtype: 'hoodie', features: { style: 'classic' } };
  const labeled = { ...shirt, color: 'Mavi', subtype: 'Gömlek' };
  expect(favoriteScore([shirt], [[labeled, labeled], [other]])).toBe(67);
  expect(favoriteScore([shirt, other], [[shirt]])).toBe(67);
  expect(favoriteScore([shirt], [[{ ...other, features: { style: 'sport' } }]])).toBe(0);
  expect(favoriteScore([{ ...unknown, color: 'blue' }], [[shirt]])).toBe(100);
});
