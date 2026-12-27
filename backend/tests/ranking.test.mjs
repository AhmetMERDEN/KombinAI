import assert from 'node:assert/strict';
import test from 'node:test';
import { isRankingRequest, rankOutfits } from '../supabase/functions/rank-outfits/ranking.ts';

const shirt = { id: crypto.randomUUID(), category: 'top', color: 'blue', subtype: 'shirt',
  name: 'Özel ad', photo_path: 'private.jpg', account_id: crypto.randomUUID() };
const jeans = { id: crypto.randomUUID(), category: 'bottom', color: 'black', subtype: null };
const dress = { id: crypto.randomUUID(), category: 'one_piece', color: 'unknown', subtype: 'dress' };
const garments = [shirt, jeans, dress];

test('sıralama yalnız sıcaklık ve yağış kabul eder', () => {
  const valid = weather => isRankingRequest({ version: '1', candidates, context: { weather } });
  const sunny = { tempC: 25, rain: false };
  assert.ok(valid(sunny));
  for (const weather of [null, {}, { ...sunny, rain: 0 }, { ...sunny, tempC: 61 },
    { ...sunny, tempC: NaN }, { ...sunny, provinceId: 6 }, { ...sunny, lat: 39, lon: 32 }]) {
    assert.equal(valid(weather), false);
  }
});

test('hava etkinlikten önce gelir, sıcak havada sabit kaban korunur', async () => {
  const { priority } = await import('../supabase/functions/_shared/context.ts');
  const extra = (category, subtype) => ({ id: crypto.randomUUID(), category, subtype, color: 'black' });
  const coat = extra('outerwear', 'coat');
  const sandals = extra('footwear', 'sandals');
  const boots = extra('footwear', 'boots');
  const items = [...garments, coat, boots, sandals];
  const cold = { weather: { tempC: 9, rain: true }, event: 'work', style: 'classic' };
  assert.deepEqual(priority([shirt, coat, boots], cold), [2, 1, 1]);
  const rank = async (tempC, rain, pairs) => {
    const input = pairs.map((pair, i) => ({ code: 'C' + (i + 1), garmentIds: pair.map(g => g.id) }));
    const result = await rankOutfits(input, items, undefined, fetch,
      { event: 'work', style: 'classic', weather: { tempC, rain } });
    return result.results[0].code;
  };
  for (const tempC of [9, 10, 24, 25]) {
    assert.equal(await rank(tempC, false, [[shirt, jeans], [dress, coat]]), tempC < 10 ? 'C2' : 'C1');
    assert.equal(await rank(tempC, false, [[shirt, jeans, coat], [dress]]), tempC >= 25 ? 'C2' : 'C1');
    assert.equal(await rank(tempC, true, [[shirt, jeans, sandals], [dress, boots]]), 'C2');
  }
  assert.equal(await rank(25, false, [[dress, coat], [shirt, jeans, coat]]), 'C2');
});
const candidates = [
  { code: 'C1', garmentIds: [shirt.id, jeans.id] },
  { code: 'C2', garmentIds: [dress.id] },
];
const first = { code: 'C1', reason: 'Nötr renk, canlı rengi dengeliyor.' };
const second = { code: 'C2', reason: 'Tek parça günlük bir görünüm sunuyor.' };

test('hibrit istek yalnız mevcut kodların sınırlı sinyallerini kabul eder', () => {
  const input = { version: '73', candidates, rankingVersion: 2 };
  assert.ok(isRankingRequest(input));
  assert.ok(isRankingRequest({ ...input, season: 'fall', signalsByCode: { C1: { favorite: 0, novelty: 100 } } }));
  for (const change of [{ rankingVersion: '2' }, { rankingVersion: 1 }, { season: 'constructor' },
    { season: null }, ...[null, [], { C3: {} }, { C1: null }, { C1: [] }, { C1: { history: 1 } },
      ...[-1, 101, 1.5, '1', null].map(favorite => ({ C2: { favorite } }))].map(signalsByCode => ({ signalsByCode }))]) {
    assert.equal(isRankingRequest({ ...input, ...change }), false);
  }
  assert.equal(isRankingRequest({ version: '73', candidates, season: 'winter' }), false);
});

const dresses = [undefined, ['summer'], ['winter']].map((seasons, i) => ({
  ...dress, id: String(i + 1), features: seasons ? { seasons } : {},
}));
const trio = dresses.map(({ id }) => ({ code: 'C' + id, garmentIds: [id] }));
const hybrid = { rankingVersion: 2 };
const codes = result => result.results.map(row => row.code);

test('mevsim eksikse nötr, hava varsa mevsim etkisiz, model kapalıysa ortak sıra korunur', async () => {
  const options = { ...hybrid, season: 'winter', signalsByCode: { C2: { favorite: 100 } } };
  const rank = context => rankOutfits(trio.toReversed(), dresses, undefined, fetch, context, options);
  assert.deepEqual(codes(await rank({})), ['C3', 'C1', 'C2']);
  assert.deepEqual(codes(await rank({ weather: { tempC: 20, rain: false } })), ['C2', 'C1', 'C3']);
});

test('Gemini yalnız eşitleri ayırır, tek geçerli satırı tamamlar ve dayanaksız gerekçeyi eler', async () => {
  const third = { ...second, code: 'C3' };
  const rank = (rows, options = hybrid) => rankOutfits(trio, dresses, 'key', async () => response(rows), {}, options);
  assert.deepEqual(codes(await rank([third])), ['C3', 'C1', 'C2']);
  assert.deepEqual(codes(await rank([third, second, { ...second, code: 'C1' }],
    { ...hybrid, signalsByCode: { C1: { novelty: 51 } } })), ['C1', 'C3', 'C2']);
  const result = await rank([third, third, { ...first, code: 'C2' }]);
  assert.deepEqual(codes(result), ['C3', 'C1', 'C2']);
  assert.ok(result.results.every(row => row.reason && row.reason !== first.reason));
  assert.deepEqual(codes(await rank(null)), ['C1', 'C2', 'C3']);
});

test('üçüncü sıra için eşitliğin iki tarafı da modele gider', async () => {
  const items = [...dresses, { ...dress, id: '4' }];
  const input = [...trio, { code: 'C4', garmentIds: ['4'] }];
  let sent;
  const result = await rankOutfits(input, items, 'key', async (_, init) => {
    sent = JSON.parse(JSON.parse(init.body).contents[0].parts[0].text);
    return response([{ ...second, code: 'C4' }]);
  }, {}, { ...hybrid, signalsByCode: { C1: { favorite: 100 }, C2: { favorite: 90 } } });
  assert.deepEqual(sent.map(row => row.code), ['C3', 'C4']);
  assert.deepEqual(codes(result), ['C1', 'C2', 'C4']);
});

test('eşitlikte ikinci varyanttan önce farklı temel seçilir', async () => {
  const coat = { id: '4', category: 'outerwear', color: 'unknown', subtype: 'coat' };
  const input = [trio[0], { code: 'C2', garmentIds: ['1', '4'] }, trio[2]];
  const result = await rankOutfits(input, [...dresses, coat], 'key',
    async () => response([{ ...second, code: 'C1' }, second]), {}, hybrid);
  assert.deepEqual(codes(result), ['C1', 'C3', 'C2']);
});
const response = results => Response.json({ candidates: [
  { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(results) }] } },
] });

test('stil etkinlikten sonra, renk ve modelden önce gelir', async () => {
  const { priority } = await import('../supabase/functions/_shared/context.ts');
  const hoodie = { ...shirt, id: crypto.randomUUID(), subtype: 'hoodie', color: 'black' };
  const sneakers = { category: 'footwear', subtype: 'Spor ayakkabı', color: 'Bej' };
  assert.deepEqual(priority([hoodie, sneakers], { style: 'sport' }), [0, 2]);
  assert.deepEqual(priority([shirt, sneakers, jeans], { style: 'simple' }), [0, 2]);
  assert.deepEqual(priority([shirt, { ...jeans, subtype: 'trousers' }], { event: 'daily', style: 'classic' }), [0, 2]);
  for (const style of ['simple', 'sport', 'classic']) {
    assert.ok(isRankingRequest({ version: '1', candidates, context: { style } }));
    assert.ok(isRankingRequest({ version: '1', candidates, context: { event: 'work', style } }));
  }
  for (const style of [null, 'Classic', 'constructor', [], 1]) {
    assert.equal(isRankingRequest({ version: '1', candidates, context: { style } }), false);
  }
  const input = [candidates[0], { code: 'C2', garmentIds: [hoodie.id, jeans.id] }];
  for (const [context, winner] of [[{ style: 'classic' }, 'C1'], [{ event: 'occasion', style: 'classic' }, 'C1'],
    [{ event: 'school', style: 'classic' }, 'C2'], [{ event: 'work', style: 'sport' }, 'C1']]) {
    const result = await rankOutfits(input, [shirt, hoodie, jeans], 'key', async () => response([second, first]), context);
    assert.equal(result.results[0].code, winner);
  }
});

test('workFirst', async () => {
  const { priority } = await import('../supabase/functions/_shared/context.ts');
  const workPair = [shirt, { ...jeans, subtype: 'trousers' }];
  assert.deepEqual(priority(workPair, { event: 'work' }), [2]);
  const valid = { version: '1', candidates };
  assert.equal(isRankingRequest({ ...valid, context: { event: 'other' } }), false);
  assert.deepEqual(priority([shirt, jeans], { event: 'work' }), [1]);
  assert.deepEqual(priority([dress], { event: 'occasion' }), [1]);
  assert.deepEqual(priority([{ ...shirt, subtype: 'Bluz' }, workPair[1]], { event: 'occasion' }), [2]);
  assert.deepEqual(priority([{ ...shirt, subtype: 'hoodie' }, { ...jeans, subtype: 'jeans' }],
    { event: 'school' }), [2]);
});

test('bağlam yalnızca bilinen etkinlikleri kabul eder', () => {
  const valid = { version: '1', candidates };
  for (const event of ['daily', 'work', 'school', 'occasion']) {
    assert.ok(isRankingRequest({ ...valid, context: { event } }));
  }
  assert.ok(isRankingRequest({ ...valid, context: {} }));
  for (const context of [null, [], 'work', { event: null }, { event: 'constructor' },
    { event: 'work', extra: true }, { weather: 'sun' }]) {
    assert.equal(isRankingRequest({ ...valid, context }), false);
  }
  assert.equal(isRankingRequest({ ...valid, context: {}, extra: true }), false);
});

test('etkinlik, renk ve eşitlikte model sırası uygulanır, eksikler geçerli kodlarla tamamlanır', async () => {
  const trousers = { ...jeans, subtype: 'trousers' };
  const tshirt = { ...shirt, id: crypto.randomUUID(), subtype: 'tshirt', color: 'black' };
  const denim = { ...jeans, id: crypto.randomUUID(), subtype: 'jeans' };
  const items = [shirt, trousers, tshirt, denim];
  const input = [[shirt, trousers], [tshirt, denim], [shirt, denim], [tshirt, trousers]]
    .map((pair, i) => ({ code: 'C' + (i + 1), garmentIds: pair.map(item => item.id) }));
  const fetcher = async () => response([second, { ...first, code: 'C3' }, { ...first, code: 'C9' }]);
  for (const [event, expected] of [['work', ['C1', 'C4', 'C3']], ['daily', ['C2', 'C4', 'C3']]]) {
    const result = await rankOutfits(input, items, 'key', fetcher, { event });
    assert.deepEqual(result.results.map(row => row.code), expected);
    assert.ok(result.results.every(row => row.reason.trim()));
  }
  const tied = items.map(item => ({ ...item, color: 'black' }));
  const result = await rankOutfits(input, tied, 'key', async () => response([{ ...first, code: 'C4' }]),
    { event: 'work' });
  assert.deepEqual(result.results.map(row => row.code), ['C1', 'C4', 'C3']);
  assert.equal((await rankOutfits(input, items, undefined, fetch, { event: 'daily' })).results[0].code, 'C2');
  assert.deepEqual(await rankOutfits(input, items, undefined, fetch, {}), { status: 'fallback' });
  for (const invalid of [[shirt.id], [shirt.id, crypto.randomUUID()]]) {
    assert.deepEqual(await rankOutfits([{ code: 'C1', garmentIds: invalid }], items, 'key', fetcher,
      { event: 'work' }), { status: 'invalid' });
  }
});

test('sürüm, geçici kodlar ve sınırlı sayıda parça kimliği doğrulanır', () => {
  const input = { version: '9007199254740993', candidates };
  assert.ok(isRankingRequest(input));
  for (const invalid of [
    null, { ...input, version: 1 }, { ...input, version: '-1' }, { ...input, accountId: shirt.account_id },
    { ...input, candidates: [] }, { ...input, candidates: [candidates[0], candidates[0]] },
    { ...input, candidates: Array.from({ length: 25 }, (_, i) => ({ ...candidates[0], code: 'C' + (i + 1) })) },
    ...[null, { code: shirt.id }, { code: 'Özel ad' }, { garmentIds: ['bad'] }, { garmentIds: [] },
      { garmentIds: [shirt.id, shirt.id] }, { garmentIds: Array.from({ length: 6 }, () => crypto.randomUUID()) },
      { name: 'Özel ad' }].map(change => ({ ...input, candidates: [change && { ...candidates[0], ...change }] })),
  ]) assert.equal(isRankingRequest(invalid), false);
});

test('Gemini yalnızca geçici kod ve izinli etiketleri alır', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  let request;
  const result = await rankOutfits(candidates, garments, 'test-secret', async (url, init) => {
    request = { url, ...init };
    return response([second, first]);
  });
  assert.deepEqual(result, { status: 'ready', results: [second, first] });
  assert.equal(timeout.mock.calls[0].arguments[0], 120_000);
  assert.equal(request.signal, timeout.mock.calls[0].result);
  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(request.redirect, 'error');
  const body = JSON.parse(request.body);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(body.generationConfig.responseJsonSchema.items.properties.code.enum, ['C1', 'C2']);
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: JSON.stringify([
    { code: 'C1', garments: [{ category: 'top', color: 'blue', subtype: 'shirt' },
      { category: 'bottom', color: 'black' }] },
    { code: 'C2', garments: [{ category: 'one_piece', color: 'unknown', subtype: 'dress' }] },
  ]) }] }]);
  assert.doesNotMatch(request.body, /test-secret|Özel ad|private.jpg|[a-f0-9]{8}-[a-f0-9]{4}/);
});

test('yabancı ve tekrarlanan kodlar, şema dışı ve Türkçe olmayan gerekçeler elenir', async () => {
  const results = [null, { ...first, code: 'C3' }, { ...first, extra: true }, { ...first, reason: '' },
    { ...first, reason: 'Good match.' }, { ...first, reason: 'a'.repeat(200) },
    second, { ...first, code: 'C2' }, first];
  assert.deepEqual(await rankOutfits(candidates, garments, 'key', async () => response(results)),
    { status: 'ready', results: [second, first] });
});

test('yalnızca ilk üç farklı ve geçerli sonuç model sırasıyla döner', async () => {
  const items = Array.from({ length: 4 }, () => ({ ...dress, id: crypto.randomUUID() }));
  const input = items.map(({ id }, i) => ({ code: 'C' + (i + 1), garmentIds: [id] }));
  const results = ['C4', 'C2', 'C3', 'C1'].map(code => ({ ...second, code }));
  assert.deepEqual(await rankOutfits(input, items, 'key', async () => response(results)),
    { status: 'ready', results: results.slice(0, 3) });
});

test('eksik temel, tekrar, yabancı kimlik veya geçersiz etiket modele ulaşmaz', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return response([first]); };
  assert.equal((await rankOutfits(candidates, [shirt, jeans], 'key', fetcher)).status, 'invalid');
  const bag = { id: crypto.randomUUID(), category: 'accessory', color: 'black', subtype: 'bag' };
  const sameOutfit = [candidates[1], { code: 'C3', garmentIds: [dress.id, bag.id] }];
  assert.equal((await rankOutfits(sameOutfit, [dress, bag], 'key', fetcher)).status, 'invalid');
  for (const items of [[shirt], [shirt, dress], [shirt, jeans, dress], [shirt, jeans, shirt],
    [dress, { ...dress, id: crypto.randomUUID() }], [{ ...dress, color: 'private' }],
    [{ ...dress, subtype: 'shirt' }], [{ ...dress, category: 'private' }]]) {
    const input = [{ code: 'C1', garmentIds: items.map(item => item.id) }];
    const result = await rankOutfits(input, items, 'key', fetcher);
    assert.equal(result.status, 'invalid');
  }
  assert.equal(calls, 0);
});

test('zaman aşımı, sağlayıcı hatası veya boş sıralama temel öneriye geçiş bildirir', async () => {
  for (const fetcher of [
    async () => { throw new DOMException('private', 'TimeoutError'); },
    async () => new Response('private', { status: 429 }),
    async () => response({ results: [first] }), async () => response([]),
    async () => response([{ ...first, code: 'C3' }]),
  ]) assert.deepEqual(await rankOutfits(candidates, garments, 'key', fetcher), { status: 'fallback' });
  assert.deepEqual(await rankOutfits(candidates, garments, undefined), { status: 'fallback' });
});
