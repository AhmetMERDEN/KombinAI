import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { provinces, provinceOptions } from '../supabase/functions/_shared/provinces.ts';
import { currentWeather } from '../supabase/functions/weather/current.ts';

const signal = new AbortController().signal;

test('provinceCoverage', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error(); });
  assert.equal(new Set(provinces.map(p => p.id)).size, 81);
  assert.equal(new Set(provinces.map(p => p.name)).size, 81);
  assert.equal(new Set(provinces.map(p => [p.lat, p.lon].join())).size, 81);
  assert.deepEqual(provinces.map(p => p.id), Array.from({ length: 81 }, (_, i) => i + 1));
  assert.deepEqual(provinceOptions, provinces.map(({ id, name }) => ({ id, name })));
  assert.deepEqual(provinces[33], { id: 34, name: 'İstanbul', lat: 41.01384, lon: 28.94966 });
  assert.deepEqual(provinces[80], { id: 81, name: 'Düzce', lat: 40.83889, lon: 31.16389 });
  assert.equal(await currentWeather(82, signal), null);
  for (const id of [0, -1, 1.1, '34', NaN, null]) assert.equal(await currentWeather(id, signal), null);
  assert.equal(await currentWeather(34, AbortSignal.abort()), null);
  assert.equal(fetch.mock.callCount(), 0);
});

// Run the Edge handler with the real request parser and a local Supabase stand-in.
let handler;
const db = {
  auth: { getUser: async () => ({ data: { user: { id: 'account' } } }) },
  from: () => db,
  select: () => db,
  eq: () => db,
  maybeSingle: async () => ({ data: { id: 'account' } }),
};
globalThis.Deno = { serve: callback => { handler = callback; }, env: { get() {} } };
const hooks = registerHooks({
  resolve(name, context, next) {
    if (!name.startsWith('npm:@supabase/supabase-js@')) return next(name, context);
    return { shortCircuit: true, url: 'data:text/javascript,export const createClient = () => globalThis.weatherDb' };
  },
});
globalThis.weatherDb = db;
await import('../supabase/functions/weather/index.ts');
hooks.deregister();

function post(body, authorization = 'Bearer token') {
  return handler(new Request('https://local/weather', {
    method: 'POST', headers: { authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

test('reject unauthorized, inactive and malformed requests before fetch', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error(); });
  assert.equal((await post({ provinceId: 34 }, '')).status, 401);
  for (const provinceId of [0, 82, 1.5, '34', null, true, [1]]) {
    assert.equal((await post({ provinceId })).status, 400);
  }
  assert.equal((await post({ provinceId: 34, lat: 1 })).status, 400);
  assert.equal((await post({ provinceId: 'x'.repeat(1024) })).status, 413);
  t.mock.method(db, 'maybeSingle', async () => ({ data: null }));
  assert.equal((await post({ provinceId: 34 })).status, 403);
  assert.equal(fetch.mock.callCount(), 0);
});

const now = () => Math.floor(Date.now() / 1000);
function forecast(fields = {}) {
  return Response.json({
    current_units: { time: 'unixtime', temperature_2m: '°C', precipitation: 'mm' },
    current: { time: now(), temperature_2m: -2.5, precipitation: 0.1, ...fields },
  });
}

test('only send center coordinates and weather parameters', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => forecast());
  const response = await post({ provinceId: 34 });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { tempC: -2.5, rain: true });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).origin, 'https://api.open-meteo.com');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
    latitude: '41.01384', longitude: '28.94966', current: 'temperature_2m,precipitation', timeformat: 'unixtime',
  });
  assert.equal(options.headers, undefined);
  fetch.mock.mockImplementation(async () => forecast({ precipitation: 0 }));
  assert.deepEqual(await currentWeather(81, signal), { tempC: -2.5, rain: false });
});

test('bad, stale or unavailable data returns 503', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const response of [
    new Response(null, { status: 429 }), new Response('{'), Response.json({}),
    forecast({ time: now() - 7201 }), forecast({ time: now() + 600 }),
    forecast({ time: null }), forecast({ temperature_2m: '5' }), forecast({ temperature_2m: 999 }),
    forecast({ precipitation: -1 }), forecast({ precipitation: null }),
  ]) {
    fetch.mock.mockImplementation(async () => response);
    assert.equal((await post({ provinceId: 81 })).status, 503);
  }
});

test('abort a stalled weather request after five seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const started = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    started.resolve(signal);
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const response = post({ provinceId: 34 });
  const pending = await started.promise;
  t.mock.timers.tick(4999);
  assert.equal(pending.aborted, false);
  t.mock.timers.tick(1);
  assert.equal((await response).status, 503);
});
