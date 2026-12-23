import assert from 'node:assert/strict';
import test from 'node:test';
import { api, base, client, createAccount, server } from './local-api.mjs';

test('hesap silme yalnızca sahibinin tüm oturumlarında erişimi kapatır ve tek iş oluşturur', async t => {
  const owner = await createAccount(t);
  const second = await owner.login();
  const other = await createAccount(t);
  const send = (headers, body) => fetch(base + '/functions/v1/delete-account', {
    method: 'POST', headers, body,
  });
  await api('/rest/v1/garments', server, 'POST', {
    account_id: owner.id, name: 'Kazak', category: 'top', color: 'gray',
  });
  const wardrobe = headers => api('/rest/v1/garments?select=id', headers);
  assert.equal((await wardrobe(second)).length, 1);
  assert.equal((await send(client)).status, 401);
  assert.equal((await send(owner.headers, JSON.stringify({ owner_id: other.id }))).status, 400);
  const direct = await fetch(base + '/rest/v1/rpc/request_account_deletion', {
    method: 'POST', headers: { ...owner.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner_id: other.id }),
  });
  assert.ok([403, 404].includes(direct.status));
  assert.equal((await wardrobe(owner.headers)).length, 1);
  const responses = await Promise.all([send(owner.headers), send(second)]);
  assert.deepEqual(responses.map(r => r.status), [202, 202]);
  assert.deepEqual(await wardrobe(owner.headers), []);
  assert.deepEqual(await wardrobe(second), []);
  assert.deepEqual(await api('/rest/v1/accounts?select=id', other.headers), [{ id: other.id }]);
  const jobs = '/rest/v1/account_cleanup_jobs?account_id=eq.' + owner.id;
  assert.equal((await fetch(base + jobs, { headers: owner.headers })).status, 403);
  assert.deepEqual(await api('/rest/v1/accounts?select=status&id=eq.' + owner.id, server),
    [{ status: 'deleting' }]);
  const queued = await api(jobs, server);
  assert.equal(queued.length, 1);
  assert.equal((await send(owner.headers)).status, 202);
  assert.deepEqual(await api(jobs, server), queued);
});
