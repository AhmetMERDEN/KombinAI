import type { Category, Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { buildCandidates } from '../buildCandidates';
import { large } from '../fixtures/outfitCases';
import { noveltyScore, outfitKey } from '../personalization';

function item(id: string, category: Category): Garment {
  return {
    id, category, name: id, color: 'unknown', subtype: null,
    photoPath: `account/${id}.jpg`, updatedAt: '2026-12-22T12:00:00Z',
  };
}

const shirt = item('shirt', 'top');
const blouse = item('blouse', 'top');
const jeans = item('jeans', 'bottom');
const skirt = item('skirt', 'bottom');
const dress = item('dress', 'one_piece');
const jacket = item('jacket', 'outerwear');
const boots = item('boots', 'footwear');
const bag = item('bag', 'accessory');
const coat = { ...item('winter-coat', 'outerwear'), subtype: 'coat' };

test('son güçlü çiftin üç varyantını korur ve ters dolapta C1–C24 değişmez', () => {
  const { candidates } = buildCandidates(large);
  expect(candidates).toHaveLength(24);
  expect(candidates.slice(0, 3)).toEqual([1, 2, 3].map(i => ({
    code: `C${i}`, garmentIds: ['top20', 'bottom10', `footwear0${i}`],
  })));
  expect(buildCandidates([...large].reverse()).candidates).toEqual(candidates);
});

test('eşit uyumda daha önce görülmeyen kombin öne geçer', () => {
  const recent = [outfitKey([blouse, jeans])];
  const { candidates } = buildCandidates([blouse, shirt, jeans], undefined, {
    signals: (pieces: Garment[]) => ({ novelty: noveltyScore(pieces, recent) }),
  });
  expect(candidates[0].garmentIds).toEqual(['shirt', 'jeans']);
});

test('etkinliği stilden, stili uyumdan önce değerlendirir', () => {
  const garments = [
    { ...blouse, color: 'blue' }, { ...jeans, color: 'blue' },
    { ...shirt, subtype: 'shirt' }, { ...item('hoodie', 'top'), subtype: 'hoodie' },
  ];
  const { candidates } = buildCandidates(garments, undefined, {
    context: { event: 'work', style: 'sport' },
  });
  expect(candidates.map(c => c.garmentIds[0])).toEqual(['shirt', 'hoodie', 'blouse']);
});

test('sabit aksesuar kısmi puanlamada da bulunur ve son ayakkabı seçilebilir', () => {
  const { candidates } = buildCandidates([dress, ...items(12, 'footwear'), bag], bag.id, {
    signals: (pieces: Garment[]) => {
      expect(pieces).toContain(bag);
      return { favorite: pieces.some(g => g.id === 'footwear-11') ? 100 : 0 };
    },
  });
  expect(candidates[0].garmentIds).toEqual(['dress', 'footwear-11', 'bag']);
});

test('hotAnchor', () => {
  const garments = [dress, coat, boots];
  const hot = { context: { weather: { tempC: 25, rain: false } } };
  const hotUnanchored = buildCandidates(garments, undefined, hot).candidates;
  const hotAnchored = buildCandidates(garments, coat.id, hot).candidates;
  expect(hotUnanchored[0].garmentIds).not.toContain(coat.id);
  expect(hotAnchored.length).toBeGreaterThan(0);
  expect(hotAnchored.every(c => c.garmentIds.includes(coat.id))).toBe(true);
});

test.each([9, 10, 24, 25])('%i °C ve yağışta sınırdan önce uygun varyantı ayırır', tempC => {
  const sandals = items(30, 'footwear').map(g => ({ ...g, subtype: 'sandals' }));
  const garments = [...items(30, 'one_piece'), ...items(30, 'outerwear'), coat,
    ...sandals, { ...boots, subtype: 'Bot' }];
  const { candidates } = buildCandidates(garments, undefined, { context: { weather: { tempC, rain: true } } });
  expect(candidates).toHaveLength(24);
  const first = candidates[0].garmentIds;
  expect(first).toContain(boots.id);
  if (tempC === 9) expect(first).toContain(coat.id);
  else if (tempC === 25) expect(first).toHaveLength(2);
  else expect(first).not.toContain(coat.id);
});

test('ayakkabı olmadan üst ve alt çiftlerini ve tek parçayı ayrı adaylar yapar', () => {
  const { candidates, missing } = buildCandidates([shirt, blouse, jeans, skirt, dress]);
  expect(missing).toEqual([]);
  expect(candidates.map(candidate => candidate.garmentIds).sort()).toEqual([
    ['blouse', 'jeans'], ['blouse', 'skirt'], ['dress'], ['shirt', 'jeans'], ['shirt', 'skirt'],
  ]);
});

test('iki üstü eşleştirmez ve eksik kategorileri bildirir', () => {
  expect(buildCandidates([shirt, blouse])).toEqual({ candidates: [], missing: ['bottom'] });
  expect(buildCandidates([shirt], shirt.id)).toEqual({ candidates: [], missing: ['bottom'] });
  expect(buildCandidates([jeans])).toEqual({ candidates: [], missing: ['top'] });
  for (const garments of [[], [jacket, bag]]) {
    expect(buildCandidates(garments)).toEqual({ candidates: [], missing: ['top', 'bottom', 'one_piece'] });
  }
});

test('seçilen temel parçayı başka bir temelle değiştirmez', () => {
  const garments = [shirt, blouse, jeans, skirt, dress];
  const ids = (id: string) => buildCandidates(garments, id).candidates.map(c => c.garmentIds);
  expect(ids(blouse.id)).toEqual([['blouse', 'jeans'], ['blouse', 'skirt']]);
  expect(ids(skirt.id)).toEqual([['blouse', 'skirt'], ['shirt', 'skirt']]);
  expect(ids(dress.id)).toEqual([['dress']]);
  expect(ids('deleted')).toEqual([]);
  expect(buildCandidates([shirt, dress], shirt.id)).toEqual({ candidates: [], missing: ['bottom'] });
  expect(buildCandidates([jeans, dress], jeans.id)).toEqual({ candidates: [], missing: ['top'] });
});

test('her d?? giyim se?ene?i i?in yaln?z en iyi aksesuar? veya aksesuars?z aday? tutar', () => {
  const garments = [dress, jacket, boots, bag, item('belt', 'accessory')];
  const { candidates } = buildCandidates(garments, undefined, {
    signals: pieces => ({
      favorite: pieces.includes(bag) ? 0 : pieces.includes(jacket) === pieces.some(g => g.id === 'belt') ? 100 : 0,
    }),
  });
  expect(candidates.map(c => c.garmentIds)).toEqual([
    ['dress', 'boots', 'jacket', 'belt'], ['dress', 'boots'],
  ]);
});

test.each([jacket, boots, bag])('seçilen $category parçasını her adayda sabit tutar', anchor => {
  const garments = [
    shirt, jeans, dress, item('coat', 'outerwear'), item('heels', 'footwear'),
    item('belt', 'accessory'), jacket, boots, bag,
  ];
  const { candidates } = buildCandidates(garments, anchor.id);
  expect(candidates).toHaveLength(anchor === boots ? 6 : anchor === bag ? 8 : 4);
  for (const { garmentIds } of candidates) {
    expect(garmentIds).toContain(anchor.id);
    const categories = garmentIds.map(id => garments.find(g => g.id === id)?.category);
    expect(categories).toContain('footwear');
    expect(new Set(categories).size).toBe(categories.length);
    expect(garmentIds.includes('dress') || (garmentIds.includes('shirt') && garmentIds.includes('jeans'))).toBe(true);
  }
});

function items(count: number, category: Category) {
  return Array.from({ length: count }, (_, index) => item(`${category}-${index}`, category));
}

test('temel başına en fazla dört farklı dış giyim ve ayakkabı eşleşmesi üretir', () => {
  const garments = [dress, ...items(5, 'outerwear'), ...items(2, 'footwear'), ...items(5, 'accessory')];
  const { candidates } = buildCandidates(garments);
  expect(candidates).toHaveLength(4);
  expect(new Set(candidates.map(c => c.garmentIds.filter(id => !id.startsWith('accessory')).join())).size).toBe(4);
  expect(candidates.every(c => c.garmentIds.some(id => id.startsWith('footwear')))).toBe(true);
});

test('her temele sıra verdikten sonra yeni çeşitlere geçer ve 24 adayda durur', () => {
  const garments = [...items(3, 'top'), ...items(2, 'bottom'), dress, ...items(5, 'outerwear')];
  const { candidates } = buildCandidates(garments);
  expect(candidates).toHaveLength(24);
  expect(new Set(candidates.map(c => c.code)).size).toBe(24);
  expect(new Set(candidates.map(c => c.garmentIds.join())).size).toBe(24);
  for (const start of [0, 7, 14]) {
    const round = candidates.slice(start, start + 7);
    expect(new Set(round.map(c => c.garmentIds.filter(id => !id.startsWith('outerwear')).join())).size).toBe(7);
  }
});

test('eşit temelleri sıralı kimliklerle seçer ve son tek parçayı da puanlar', () => {
  const garments = [...items(30, 'top'), ...items(30, 'bottom'), dress];
  const { candidates } = buildCandidates(garments, undefined, {
    signals: pieces => ({ favorite: pieces.includes(dress) ? 100 : 0 }),
  });
  expect(candidates).toHaveLength(24);
  expect(candidates[0].garmentIds).toEqual(['dress']);
  expect(candidates[1].garmentIds).toEqual(['top-0', 'bottom-0']);
  expect(candidates[2].garmentIds).toEqual(['top-1', 'bottom-0']);
});
