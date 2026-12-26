import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { api, base, client, createAccount, server } from './local-api.mjs';

// Resolve the Edge Runtime's pinned npm import against the backend lockfile.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === 'npm:jpeg-js@0.4.4' ? 'jpeg-js' : name, context);
  },
});
const { cleanPhoto } = await import('../supabase/functions/clean-photo/clean.ts');
hooks.deregister();

const limit = 5 * 1024 * 1024;
const consent = { 'X-Photo-Cleanup': 'white-background' };
const dark = [24, 40, 64];
const ground = [176, 192, 208];

function product(width = 96, height = 96, blank = false) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shirt = y >= 16 && y < 80 && Math.abs(x - 48) < (y < 40 ? 40 : 24);
      const print = x >= 40 && x < 56 && y >= 32 && y < 48;
      data.set([...(!blank && shirt && !print ? dark : ground), 255], (y * width + x) * 4);
    }
  }
  return jpeg.encode({ width, height, data, exifBuffer: Buffer.from('synthetic') }, 95).data;
}

function send(headers, body, approval = consent, type = 'image/jpeg') {
  return fetch(base + '/functions/v1/clean-photo', {
    method: 'POST', headers: { ...headers, ...approval, 'Content-Type': type }, body,
  });
}

test('whiteBackground', async t => {
  const { id, headers } = await createAccount(t);
  const source = product(1600);
  assert.ok(jpeg.decode(source).exifBuffer);
  const response = await send(headers, source);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.ok(bytes.length <= limit);
  const { width, height, data, exifBuffer } = jpeg.decode(bytes);
  assert.equal(exifBuffer, undefined);
  assert.deepEqual([width, height], [1600, 96]);
  const pixel = (x, y) => data.subarray(4 * (y * width + x), 4 * (y * width + x) + 3);
  for (const x of [0, width - 1]) {
    for (const y of [0, height - 1]) assert.ok(pixel(x, y).every(v => v >= 245));
  }
  assert.ok(pixel(48, 64).every((v, i) => Math.abs(v - dark[i]) < 10));
  assert.ok(pixel(48, 40).every((v, i) => Math.abs(v - ground[i]) < 10));
  assert.deepEqual(await api('/rest/v1/photo_drafts?account_id=eq.' + id, server), []);
  assert.deepEqual(await api('/storage/v1/object/list/wardrobe-photos', server, 'POST', { prefix: id + '/' }), []);
});

test('oturum, açık onay ve geçerli JPEG gerektirir', async t => {
  const { headers } = await createAccount(t);
  const source = product();
  assert.equal((await send(client, source)).status, 401);
  assert.equal((await send(headers, source, {})).status, 403);
  assert.equal((await send(headers, source, { 'X-Photo-Analysis': 'gemini' })).status, 403);
  assert.equal((await send(headers, source, consent, 'image/png')).status, 415);
  assert.equal((await send(headers, source.subarray(0, -2))).status, 415);
  assert.equal((await send(headers, product(1601))).status, 415);
  assert.equal((await send(headers, Buffer.alloc(limit + 1))).status, 413);
  assert.equal((await send(headers, product(96, 96, true))).status, 422);
});

test('zemin rengindeki kapalı baskıyı genel renk eşiği siler, bağlantılı maske korur', async () => {
  const source = product();
  const before = Buffer.from(source);
  const { data } = jpeg.decode(source);
  const offset = (40 * 96 + 48) * 4;
  const print = data.subarray(offset, offset + 3);
  assert.ok(print.every((value, i) => Math.abs(value - data[i]) <= 32));
  const result = await cleanPhoto(source, new AbortController().signal);
  const output = jpeg.decode(result).data;
  assert.ok(print.every((value, i) => Math.abs(value - output[offset + i]) < 10));
  assert.deepEqual(source, before);
});

test('iptal veya zaman aşımı sonrası kodlama yapmaz', async t => {
  const source = product();
  const encode = t.mock.method(jpeg, 'encode');
  const controller = new AbortController();
  const pending = cleanPhoto(source, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  let now = 0;
  t.mock.method(performance, 'now', () => now += 6000);
  await assert.rejects(cleanPhoto(source, new AbortController().signal), e => e.status === 504);
  assert.equal(encode.mock.callCount(), 0);
});

test('5 MiB üstü çıktıyı döndürmez', async t => {
  const source = product();
  t.mock.method(jpeg, 'encode', () => ({ data: Buffer.alloc(limit + 1) }));
  assert.equal(await cleanPhoto(source, new AbortController().signal), null);
});
