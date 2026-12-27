import { buildCandidates } from '../buildCandidates';
import { outfitKey } from '../personalization';
import { byCompatibility, exhaustiveTop3, recall, summarize } from '../fixtures/exhaustive';
import { cases, large, pieces } from '../fixtures/outfitCases';

test('ceketli ve ceketsiz tüm 20 × 10 × 5 × 5 varyantı tarar', () => {
  const { count, top } = exhaustiveTop3(large, undefined, byCompatibility);
  expect(count).toBe(5000);
  expect(top.map(outfitKey)).toEqual([1, 2, 3].map(i => `bottom10|footwear0${i}|top20`));
  expect(top.map(outfitKey)).toEqual(exhaustiveTop3([...large].reverse(), undefined, byCompatibility).top.map(outfitKey));
});

test('eşitlikte önce farklı temeli, sonra sıralı kimlikleri seçer', () => {
  const items = [...pieces('one_piece', 2), ...pieces('footwear', 2)];
  expect(exhaustiveTop3(items.reverse(), undefined, byCompatibility).top.map(outfitKey)).toEqual([
    'footwear01|one_piece01', 'footwear01|one_piece02', 'footwear02|one_piece01',
  ]);
});

test('öncelik puanı geçer ve her kümenin en iyi aksesuarını tutar', () => {
  const items = [...pieces('one_piece', 2, 'blue'), ...pieces('accessory', 2, 'black')];
  items[1].color = 'red';
  items[3].color = 'blue';
  const priority = (id: string) => Number(id === 'one_piece02');
  expect(byCompatibility([items[0], items[3]], [items[1], items[2]])).toBeLessThan(0);
  const { count, top } = exhaustiveTop3(items, undefined, (a, b) =>
    priority(b[0].id) - priority(a[0].id) || byCompatibility(a, b));
  expect(count).toBe(6);
  expect(top.map(row => row.map(g => g.id))).toEqual([
    ['one_piece02', 'accessory01'], ['one_piece01', 'accessory02'],
  ]);
});

test('son sıradaki güçlü çift referansta ilk sırada, eski 24 adayın dışında kalır', () => {
  const { garments } = cases.find(c => c.name === 'late strong pair')!;
  const { top } = exhaustiveTop3(garments, undefined, byCompatibility);
  expect(outfitKey(top[0])).toBe('bottom01|top26');
  const { candidates } = buildCandidates(garments);
  expect(candidates).toHaveLength(24);
  expect(candidates.flatMap(c => c.garmentIds)).not.toContain('top26');
});

test('iki adaydan biri %50, boş referans ortalama dışında kalır', () => {
  const keys = ['a', 'b'];
  expect(recall(keys, ['a', 'a'])).toBe(0.5);
  expect(summarize([recall(keys, ['a']), recall([], [])])).toEqual({ mean: 0.5, empty: 1 });
  expect(summarize([null])).toEqual({ mean: null, empty: 1 });
});

test('sabit dolaplardaki eski kısa listeleri ve bulunma oranlarını kaydeder', () => {
  expect(new Set(cases.map(c => c.name)).size).toBeGreaterThanOrEqual(20);
  const rows = cases.map(({ name, garments, anchorId }) => {
    const { top } = exhaustiveTop3(garments, anchorId, byCompatibility);
    const { candidates } = buildCandidates(garments, anchorId);
    expect(buildCandidates(garments, anchorId).candidates).toEqual(candidates);
    const byId = new Map(garments.map(g => [g.id, g]));
    const keys = candidates.map(c => outfitKey(c.garmentIds.map(id => byId.get(id)!)));
    const reference = top.map(outfitKey);
    if (anchorId) for (const row of top) expect(row.map(g => g.id)).toContain(anchorId);
    return {
      name, reference, recall: recall(reference, keys),
      shortlist: candidates.map(c => c.garmentIds.join('+')).join(' '),
    };
  });
  expect({ rows, ...summarize(rows.map(row => row.recall)) }).toMatchSnapshot();
});
