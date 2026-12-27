import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { api, base, client, createAccount, server } from './local-api.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === 'npm:jpeg-js@0.4.4' ? 'jpeg-js' : name, context);
  },
});
const { boundedRegions, detectRegions } = await import('../supabase/functions/detect-items/regions.ts');
hooks.deregister();

test('boundedRegions', () => {
  const boxes = Array.from({ length: 6 }, (_, i) => ({
    x: i / 8, y: 0, width: 1 / 8, height: 1, confidence: (i + 1) / 6,
  }));
  const sixResult = boundedRegions([...boxes, boxes[5]]);
  assert.equal(sixResult.length, 5);
  assert.deepEqual(sixResult, boxes.reverse().slice(0, 5).map(({ confidence, ...box }) => box));
  const invalidResult = boundedRegions([
    { x: -0.1 }, { y: -1 }, { width: 0 }, { height: -1 }, { x: 1 }, { y: 0.1 },
    { width: Infinity }, { x: NaN }, { confidence: NaN },
  ].map(change => ({ ...boxes[0], ...change })));
  assert.deepEqual(invalidResult, []);
});

// Six slots, each holding a shirt with a narrower torso below the sleeves.
function frame(count, width = 480) {
  const height = 96;
  const data = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < count; i++) {
    for (let y = 16; y < 80; y++) {
      const inset = y < 40 ? 8 : 16;
      for (let x = inset; x < 80 - inset; x++) {
        data.set([20, 40, 80], (y * width + i * 80 + x) * 4);
      }
    }
  }
  return jpeg.encode({ width, height, data }, 95).data;
}

test('separated shirts on a plain background', async t => {
  for (const count of [0, 1, 2, 6]) {
    const bytes = frame(count);
    const start = performance.now();
    const result = await detectRegions(bytes, new AbortController().signal);
    t.diagnostic(`${count} items: ${result.length} boxes, ${(performance.now() - start).toFixed(2)} ms`);
    assert.deepEqual(result, Array.from({ length: Math.min(count, 5) }, (_, i) => ({
      x: (80 * i + 8) / 480, y: 16 / 96, width: 64 / 480, height: 64 / 96,
    })));
  }
  await assert.rejects(detectRegions(frame(1), AbortSignal.abort()), { name: 'AbortError' });
});

test('an ambiguous border makes detection unreliable', async () => {
  const pixels = jpeg.decode(frame(2));
  pixels.data.fill(0, 80 * 4, 160 * 4);
  const bytes = jpeg.encode(pixels, 95).data;
  assert.deepEqual(await detectRegions(bytes, new AbortController().signal), []);
});

test('detect-items requires a session, consent and valid JPEG, leaving no draft or photo', async t => {
  const { headers, id } = await createAccount(t);
  const source = frame(2);
  function post(auth, body, approval = 'local', type = 'image/jpeg') {
    return fetch(base + '/functions/v1/detect-items', {
      method: 'POST', headers: { ...auth, 'X-Item-Detection': approval, 'Content-Type': type }, body,
    });
  }
  assert.equal((await post(client, source)).status, 401);
  assert.equal((await post(headers, source, '')).status, 403);
  assert.equal((await post(headers, source, 'gemini')).status, 403);
  assert.equal((await post(headers, source, 'local', 'image/png')).status, 415);
  assert.equal((await post(headers, source.subarray(0, -2))).status, 415);
  assert.equal((await post(headers, frame(1, 1601))).status, 415);
  assert.equal((await post(headers, Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
  assert.deepEqual(await (await post(headers, frame(0))).json(), []);
  const response = await post(headers, source);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), await detectRegions(source, new AbortController().signal));
  assert.deepEqual(await api('/rest/v1/photo_drafts?account_id=eq.' + id, server), []);
  assert.deepEqual(await api('/storage/v1/object/list/wardrobe-photos', server, 'POST', { prefix: id + '/' }), []);
});
