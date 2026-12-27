import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';
import { featureNames } from '../supabase/functions/_shared/domain.ts';

const photo = Uint8Array.of(255, 216, 255, 217);
const shirt = { name: 'Mavi gömlek', category: 'top', color: 'blue', subtype: 'shirt' };

function response(labels) {
  return Response.json({ candidates: [
    { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(labels) }] } },
  ] });
}

test('Gemini’ye yalnızca JPEG ve talimatları gönderir, doğrulanmış etiket döndürür', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  let request;
  const result = await analyzePhoto(photo, 'test-secret', async (url, init) => {
    request = { url, ...init };
    return response(shirt);
  });
  assert.deepEqual(result, { status: 'ready', labels: shirt });
  assert.equal(timeout.mock.calls[0].arguments[0], 120_000);
  assert.equal(request.signal, timeout.mock.calls[0].result);
  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(request.headers['x-goog-api-key'], 'test-secret');
  assert.equal(request.redirect, 'error');
  const body = JSON.parse(request.body);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
  const { color, subtype } = body.generationConfig.responseJsonSchema.properties;
  assert.equal(color.enum, undefined);
  assert.equal(subtype.enum, undefined);
  assert.deepEqual(body.contents, [{ role: 'user', parts: [
    { inlineData: { mimeType: 'image/jpeg', data: '/9j/2Q==' } },
  ] }]);
  assert.doesNotMatch(request.body, /test-secret|draftId|account_id|photo_path/);
});

test('tek çağrıda sözlük kodlarını ister ve geçerli önerileri korur', async t => {
  const labels = { ...shirt, features: {
    fabricLook: 'woven', texture: 'smooth', pattern: 'striped', fit: 'regular',
    seasons: ['spring', 'fall'], style: 'classic',
  } };
  const fetcher = t.mock.fn(async () => response(labels));
  assert.deepEqual(await analyzePhoto(photo, 'key', fetcher), { status: 'ready', labels });
  assert.equal(fetcher.mock.callCount(), 1);
  const { generationConfig } = JSON.parse(fetcher.mock.calls[0].arguments[1].body);
  const schema = generationConfig.responseJsonSchema.properties.features;
  assert.equal(schema.additionalProperties, false);
  for (const [key, names] of Object.entries(featureNames)) {
    const field = schema.properties[key];
    assert.deepEqual((key === 'seasons' ? field.items : field).enum, Object.keys(names));
  }
});

test('bozuk öneriler temel etiketleri veya diğer geçerli önerileri engellemez', async () => {
  const analyze = (features, changes = {}) =>
    analyzePhoto(photo, 'key', async () => response({ ...shirt, ...changes, features }));
  assert.deepEqual(await analyze({
    pattern: 'invalid', texture: 'smooth', seasons: ['summer', 'summer', 'snow', 'fall'],
    size: 'M', style: 'constructor', fit: ['regular'],
  }), { status: 'ready', labels: { ...shirt, features: { texture: 'smooth', seasons: ['summer', 'fall'] } } });
  for (const features of [null, [], 'invalid', { pattern: null }, { seasons: 'summer' }]) {
    assert.deepEqual(await analyze(features), { status: 'ready', labels: shirt });
  }
  const shoes = { ...shirt, category: 'footwear', subtype: 'boots' };
  assert.deepEqual(await analyze({ fit: 'regular' }, shoes), { status: 'ready', labels: shoes });
  assert.deepEqual(await analyze({}, { category: 'invalid' }), { status: 'invalid_category' });
  assert.deepEqual(await analyze({}, { color: 'navy' }), { status: 'retryable' });
  assert.deepEqual(await analyze({ style: 'sport' }, { category: null, color: 'unknown', subtype: null }),
    { status: 'needs_retake' });
});

test('özgün renk ve türü korur', async () => {
  const labels = { name: 'Kum Beji Eşofman Altı', category: 'bottom', color: 'Kum Beji', subtype: 'Eşofman Altı' };
  const result = await analyzePhoto(photo, 'key', async () => response(labels));
  assert.deepEqual(result, { status: 'ready', labels });
});

test('bilinmeyen renk ve tür kabul edilir, kategori zorunludur', async () => {
  const labels = { ...shirt, color: 'unknown', subtype: null };
  const analyze = changes => analyzePhoto(photo, 'key', async () => response({ ...labels, ...changes }));
  assert.deepEqual(await analyze({}), { status: 'ready', labels });
  assert.deepEqual(await analyze({ category: null }), { status: 'needs_retake' });
  assert.deepEqual(await analyzePhoto(photo, 'key', async () => response({ category: null })), { status: 'retryable' });
  assert.deepEqual(await analyze({ category: null, color: 'navy' }), { status: 'retryable' });
  assert.deepEqual(await analyze({ category: 'invalid' }), { status: 'invalid_category' });
  for (const changes of [{ name: '' }, { name: 'x'.repeat(61) }, { name: 'a\nb' }, { subtype: 'boots' },
    { color: 'navy' }, { color: 'A'.repeat(61) }, { subtype: 'Alt\ngiyim' }, { color: 'Bej ' },
    { extra: true }, { subtype: undefined }, { category: undefined }]) {
    assert.deepEqual(await analyze(changes), { status: 'retryable' });
  }
});

test('ret, eksik yanıt, zaman aşımı ve hizmet hatasında özel veri dönmez', async () => {
  const { candidates: [candidate] } = await response(shirt).json();
  for (const fetcher of [
    async () => { throw new Error('private'); },
    async () => new Response('private', { status: 429 }),
    async () => new Response('private'),
    async () => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }),
    async () => Response.json({ candidates: [{ ...candidate, finishReason: 'MAX_TOKENS' }] }),
    async () => Response.json({ candidates: [candidate, candidate] }),
    async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { thought: true, text: JSON.stringify(shirt) },
    ] } }] }),
    async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'private' }] } }] }),
  ]) {
    assert.deepEqual(await analyzePhoto(photo, 'key', fetcher), { status: 'retryable' });
  }
  let called = false;
  assert.deepEqual(await analyzePhoto(photo, undefined, async () => { called = true; }), { status: 'retryable' });
  assert.equal(called, false);
});
