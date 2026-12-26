import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPhoto } from '../supabase/functions/_shared/catalog.ts';

const source = Buffer.from('original');
const cutout = Buffer.from('cutout');
const product = Buffer.from('product');
const image = { inlineData: { mimeType: 'image/png', data: product.toString('base64') } };
const answer = part => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [part] } }] });
const match = { shape: true, color: true, details: true, presentation: true };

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
