import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPhoto, catalogPreview, generationEnabled } from '../supabase/functions/_shared/catalog.ts';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';

const source = Buffer.from('original');
const cutout = Buffer.from('cutout');
const product = Buffer.from('product');
const image = { inlineData: { mimeType: 'image/png', data: product.toString('base64') } };
const answer = part => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [part] } }] });
const match = { shape: true, color: true, details: true, presentation: true };

test('yalnızca açık true üretim talep eder, bütçe ayrılmadan üretim başlamaz', async t => {
  const generate = t.mock.fn(async () => product);
  for (const value of [undefined, '', 'false', '1', 'invalid']) {
    assert.equal(generationEnabled(value), false);
    assert.equal(await catalogPreview(source, cutout, { value, budgetReserved: true }, generate), cutout);
  }
  assert.equal(generationEnabled('true'), true);
  assert.equal(await catalogPreview(source, cutout, { value: 'true', budgetReserved: false }, generate), cutout);
  assert.equal(generate.mock.callCount(), 0);
});

test('kesim yoksa hazırlanmış kaynak JPEG korunur', async () => {
  assert.equal(await catalogPreview(source, null, { value: 'true', budgetReserved: true }, assert.fail), source);
});

test('anahtar yoksa analiz tekrar denenebilir, model çağrılmaz', async t => {
  const fetcher = t.mock.fn();
  assert.deepEqual(await analyzePhoto(source, undefined, fetcher), { status: 'retryable' });
  assert.equal(fetcher.mock.callCount(), 0);
});

test('üretim kapalıyken yalnız kaynak analiz edilir ve yerel kesim seçilir', async t => {
  const labels = { name: 'Mavi gömlek', category: 'top', color: 'blue', subtype: 'shirt' };
  const fetcher = t.mock.fn(async () => answer({ text: JSON.stringify(labels) }));
  assert.deepEqual(await analyzePhoto(source, 'key', fetcher), { status: 'ready', labels });
  const preview = await catalogPreview(source, cutout, { value: 'false', budgetReserved: false },
    bytes => catalogPhoto(source, bytes, 'key', new AbortController().signal, async b => b, fetcher));
  assert.equal(preview, cutout);
  assert.equal(fetcher.mock.callCount(), 1);
  const request = JSON.parse(fetcher.mock.calls[0].arguments[1].body);
  assert.equal(request.contents[0].parts[0].inlineData.data, source.toString('base64'));
});

test('üretim kesimi, doğrulama orijinali ve kaydedilecek JPEG dosyasını kullanır', async () => {
  const requests = [];
  const result = await catalogPhoto(source, cutout, 'key', new AbortController().signal,
    async bytes => bytes, async (_, init) => {
      requests.push(JSON.parse(init.body).contents[0].parts.filter(p => p.inlineData).map(p => atob(p.inlineData.data)));
      return requests.length === 1 ? answer(image) : answer({ text: JSON.stringify(match) });
    });
  assert.deepEqual(requests, [['cutout'], ['original', 'product']]);
  assert.deepEqual(result, product);
});

test('farklı kıyafet, eksik doğrulama, geçersiz resim veya servis hatasında kesim korunur', async () => {
  for (const verdict of [
    { ...match, details: false }, { ...match, presentation: false }, { ...match, color: false },
    {}, { ...match, shape: 'true' },
  ]) {
    const replies = [answer(image), answer({ text: JSON.stringify(verdict) })];
    assert.equal(await catalogPhoto(source, cutout, 'key', new AbortController().signal,
      async bytes => bytes, async () => replies.shift()), cutout);
  }
  for (const reply of [answer({ text: 'no image' }), answer(image), new Response('', { status: 429 })]) {
    assert.equal(await catalogPhoto(source, cutout, 'key', new AbortController().signal,
      async () => null, async () => reply), cutout);
  }
  assert.equal(await catalogPhoto(source, cutout, 'key', AbortSignal.abort(),
    async () => product, async () => { throw new Error('timeout'); }), cutout);
});
