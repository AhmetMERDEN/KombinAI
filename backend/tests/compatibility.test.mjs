import assert from 'node:assert/strict';
import test from 'node:test';
import { compatibility } from '../supabase/functions/_shared/compatibility.ts';

function pair(a, b, colors = ['unknown', 'unknown']) {
  return [
    { category: 'top', color: colors[0], features: a },
    { category: 'bottom', color: colors[1], features: b },
  ];
}

test('eksik bilgiler nötr, yalnız aynı renk 7000 puan', () => {
  assert.equal(compatibility([]), 5000);
  assert.equal(compatibility(pair({}, {}, ['Bilinmiyor', 'multicolor'])), 5000);
  assert.equal(compatibility(pair({ fit: 'slim' }, {})), 5000);
  assert.equal(compatibility(pair(undefined, undefined, ['Mavi', 'blue'])), 7000);
});

test('yalnız renk bilindiğinde eski sıra ve eşitlikler korunur', () => {
  for (const [colors, score] of [
    [['Mavi', 'unknown'], 5000], [['blue', 'red'], 5600], [['Black', 'Mavi'], 5600],
    [['Mavi', 'Yeşil'], 5600], [['blue', 'orange'], 5600],
    [['Bej', 'brown'], 6400], [['gray', 'Petrol mavisi'], 6400],
    [['Petrol mavisi', 'Petrol Mavisi'], 7000],
  ]) assert.equal(compatibility(pair(undefined, undefined, colors)), score);
});

test('özellikler bilindiğinde yakın ve tamamlayıcı renkler ek puan alır', () => {
  for (const color of ['Yeşil', 'Turuncu']) {
    assert.equal(compatibility(pair({ style: 'sport' }, { style: 'sport' }, ['blue', color])), 7000);
  }
});

test('stil, yüzey ve üst-alt kalıbı kendi ağırlıklarıyla katkı verir', () => {
  for (const [field, a, b, score] of [
    ['style', 'sport', 'sport', 6000], ['style', 'formal', 'sport', 4000],
    ['pattern', 'solid', 'striped', 5750], ['pattern', 'checked', 'floral', 4250],
    ['texture', 'smooth', 'ribbed', 5750], ['fabricLook', 'knit', 'denim', 5750],
    ['fit', 'loose', 'slim', 5500], ['fit', 'oversized', 'loose', 4500],
  ]) assert.equal(compatibility(pair({ [field]: a }, { [field]: b })), score, field);
});

test('sıra ve Türkçe etiketler sonucu değiştirmez, ayakkabı kalıba katılmaz', () => {
  const items = pair({ style: 'sport', fit: 'loose', pattern: 'solid' },
    { style: 'sport', fit: 'slim', pattern: 'striped' }, ['blue', 'orange']);
  items.push({ category: 'footwear', color: 'white', features: { style: 'formal' } });
  const translated = items.map((item, i) => ({ ...item, color: ['Mavi', 'Turuncu', 'Beyaz'][i] }));
  assert.equal(compatibility(items), 6910);
  assert.equal(compatibility(translated.reverse()), compatibility(items));
});

test('favori ve yenilik bağımsızdır, geçersiz sinyaller nötr kalır', () => {
  assert.equal(compatibility([], { favorite: 0, novelty: 100 }), 4750);
  assert.equal(compatibility([], { novelty: 1 }), 4755);
  for (const value of [-1, 101, 2.5, NaN, '90']) {
    assert.equal(compatibility([], { favorite: value, novelty: value }), 5000);
  }
  const features = { style: 'classic', pattern: 'solid', fit: 'slim' };
  assert.equal(compatibility(pair(features, { ...features, fit: 'loose' }, ['red', 'red']),
    { favorite: 100, novelty: 100 }), 10000);
});
