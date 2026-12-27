import assert from 'node:assert/strict';
import test from 'node:test';
import { api, base, client, createAccount, server } from './local-api.mjs';

test('hibrit sıralama güncel dolap etiketlerini istemci sinyallerinden önce kullanır', async t => {
  const owner = await createAccount(t);
  const candidates = [];
  for (const season of ['summer', 'winter']) {
    const [dress] = await api('/rest/v1/garments', server, 'POST', {
      account_id: owner.id, name: 'Elbise', category: 'one_piece', color: 'blue', features: { seasons: [season] },
    });
    candidates.push({ code: 'C' + (candidates.length + 1), garmentIds: [dress.id] });
  }
  const reply = await api('/functions/v1/rank-outfits', owner.headers, 'POST', {
    version: '2', rankingVersion: 2, season: 'winter', candidates, signalsByCode: { C1: { favorite: 100 } },
  });
  assert.deepEqual(reply.results.map(row => row.code), ['C2', 'C1']);
});

test('sıralama yalnızca güncel dolaba ve hesaba ait parçalarla kotayı kullanır', async t => {
  const owner = await createAccount(t);
  const other = await createAccount(t);
  const [dress] = await api('/rest/v1/garments', server, 'POST', {
    account_id: owner.id, name: 'Elbise', category: 'one_piece', color: 'blue',
  });
  const [shirt] = await api('/rest/v1/garments', server, 'POST', {
    account_id: other.id, name: 'Kazak', category: 'top', color: 'gray',
  });
  const input = { version: '1', candidates: [{ code: 'C1', garmentIds: [dress.id] }] };
  const send = (headers, body = input) => fetch(base + '/functions/v1/rank-outfits', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  // Reserve the last slot through RPC, so the test never invokes a live model.
  await api('/rest/v1/outfit_ranking_limits', server, 'POST', {
    account_id: owner.id, attempts: Array(39).fill(new Date().toISOString()),
  });
  const take = async () => (await api('/rest/v1/rpc/take_outfit_ranking', server, 'POST', {
    owner_id: owner.id, expected_version: '1', garment_ids: [dress.id],
  })).status;
  assert.deepEqual((await Promise.all([take(), take()])).sort(), ['rate_limited', 'ready']);
  assert.equal((await send(client)).status, 401);
  assert.equal((await send(owner.headers, { ...input, name: 'Özel' })).status, 400);
  assert.equal((await send(owner.headers, { ...input, context: { event: 'other' } })).status, 400);
  assert.equal((await send(owner.headers, { ...input, version: '0' })).status, 409);
  assert.equal((await send(owner.headers, 'x'.repeat(16384))).status, 413);
  assert.equal((await send(other.headers)).status, 409);
  const hybrid = { ...input, rankingVersion: 2, season: 'winter' };
  assert.equal((await send(other.headers, hybrid)).status, 409);
  assert.equal((await send(owner.headers, { ...hybrid, version: '0' })).status, 409);
  for (const signalsByCode of [{ C2: { favorite: 50 } }, { C1: { novelty: 101 } }]) {
    assert.equal((await send(owner.headers, { ...hybrid, signalsByCode })).status, 400);
  }
  assert.deepEqual(await (await send(owner.headers, hybrid)).json(), { status: 'rate_limited' });
  assert.equal((await send(other.headers, { ...input, context: { event: 'work' } })).status, 409);
  const incomplete = { version: '1', candidates: [{ code: 'C1', garmentIds: [shirt.id] }] };
  assert.equal((await send(other.headers, incomplete)).status, 400);
  assert.equal((await send(other.headers, { ...incomplete, context: { event: 'daily' } })).status, 400);
  const [quota] = await api('/rest/v1/outfit_ranking_limits?account_id=eq.' + other.id, server);
  assert.equal(quota.attempts.length, 2);

  const limited = await send(owner.headers);
  assert.equal(limited.status, 200);
  assert.equal(limited.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await limited.json(), { status: 'rate_limited' });
  await api('/rest/v1/accounts?id=eq.' + owner.id, server, 'PATCH', { status: 'deleting' });
  assert.equal((await send(owner.headers)).status, 409);
});
