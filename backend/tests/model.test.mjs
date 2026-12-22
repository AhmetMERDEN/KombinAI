import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';

const photo = Uint8Array.of(255, 216, 255, 217);
const shirt = { name: 'Mavi gömlek', category: 'top', color: 'blue', subtype: 'shirt' };

function response(labels) {
  return Response.json({ status: 'completed', output: [
    { type: 'reasoning' },
    { type: 'message', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(labels) }] },
  ] });
}

test('tek görseli saklamadan ve kimlik eklemeden gönderir, doğrulanmış etiket döndürür', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  let request;
  const result = await analyzePhoto(photo, 'test-secret', async (url, init) => {
    request = { url, ...init };
    return response(shirt);
  });
  assert.deepEqual(result, { status: 'ready', labels: shirt });
  assert.equal(timeout.mock.calls[0].arguments[0], 20000);
  assert.equal(request.signal, timeout.mock.calls[0].result);
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(request.headers.Authorization, 'Bearer test-secret');
  const body = JSON.parse(request.body);
  assert.equal(body.store, false);
  assert.equal(body.text.format.strict, true);
  assert.equal(body.text.format.type, 'json_schema');
  assert.equal(body.text.format.schema.additionalProperties, false);
  assert.deepEqual(body.input, [{ role: 'user', content: [
    { type: 'input_image', image_url: 'data:image/jpeg;base64,/9j/2Q==', detail: 'auto' },
  ] }]);
  assert.doesNotMatch(request.body, /test-secret|draftId|account_id|photo_path/);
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
    { color: 'navy' }, { extra: true }, { subtype: undefined }, { category: undefined }]) {
    assert.deepEqual(await analyze(changes), { status: 'retryable' });
  }
});

test('ret, eksik yanıt, zaman aşımı ve hizmet hatasında özel veri dönmez', async () => {
  for (const fetcher of [
    async () => { throw new Error('private'); },
    async () => new Response('private', { status: 429 }),
    async () => new Response('private'),
    async () => Response.json({ ...await response(shirt).json(), status: 'incomplete' }),
    async () => Response.json({ status: 'completed', output: [
      { type: 'message', status: 'completed', content: [{ type: 'refusal', refusal: 'private' }] },
    ] }),
  ]) {
    assert.deepEqual(await analyzePhoto(photo, 'key', fetcher), { status: 'retryable' });
  }
  let called = false;
  assert.deepEqual(await analyzePhoto(photo, undefined, async () => { called = true; }), { status: 'retryable' });
  assert.equal(called, false);
});
