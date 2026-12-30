import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMode, processImage } from '../supabase/functions/_shared/studio.ts';
import { modelTimeoutMs } from '../supabase/functions/_shared/modelTimeout.ts';

test('gallery, camera and invalid modes', () => {
  assert.equal(parseMode(null), 'unknown');
  for (const mode of ['flat', 'hanger']) assert.equal(parseMode(mode), mode);
  for (const mode of ['', 'unknown', 'flat, hanger', 'side']) assert.throws(() => parseMode(mode));
});

const source = Uint8Array.of(1);
const context = { category: 'top', mode: 'hanger' };
const signal = new AbortController().signal;

test('one call uses the analyzed category and camera mode', async () => {
  let calls = 0;
  for (const status of ['ok', 'wrinkles', 'incomplete', 'uncertain', 'bad', null]) {
    const result = await processImage(source, signal, 'flat-lay', context, async (_, init) => {
      calls++;
      assert.equal(init.body, source);
      const headers = new Headers(init.headers);
      assert.equal(headers.get('X-Studio-Category'), 'top');
      assert.equal(headers.get('X-Studio-Mode'), 'hanger');
      return new Response(Uint8Array.of(2), { headers: {
        'Content-Type': 'image/jpeg', 'Content-Length': '1',
        ...(status && { 'X-Studio-Result': status }),
      } });
    });
    if (!status || status === 'bad') assert.equal(result, null);
    else assert.equal(result.status, status);
  }
  assert.equal(calls, 6);
});

test('expired total budget skips service, local timeout stays at 15 seconds', async t => {
  assert.equal(modelTimeoutMs, 120000);
  const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  let calls = 0;
  const delayed = async (_, init) => {
    calls++;
    init.signal.throwIfAborted();
  };
  assert.equal(await processImage(source, AbortSignal.abort(), 'flat-lay', context, delayed), null);
  assert.equal(calls, 0);
  assert.equal(await processImage(source, signal, 'flat-lay', context, delayed), null);
  assert.equal(calls, 1);
  assert.equal(timeout.mock.calls[0].arguments[0], 15000);
});

test('rejects a segmenter that echoes the input even with ok status', async () => {
  const echo = async () => new Response(source, { headers: {
    'Content-Type': 'image/jpeg', 'Content-Length': '1', 'X-Studio-Result': 'ok',
  } });
  assert.equal(await processImage(source, signal, 'flat-lay', context, echo), null);
});
