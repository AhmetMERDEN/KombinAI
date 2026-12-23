import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { localServiceRoleKey } from '../scripts/local-key.mjs';
import { api, base, createAccount, server } from './local-api.mjs';

const internal = { ...server, Authorization: 'Bearer ' + localServiceRoleKey() };
const bucket = '/storage/v1/object/wardrobe-photos';
const jpeg = readFileSync(new URL('./sample.jpg', import.meta.url));
const run = (id, headers = internal) => fetch(base + '/functions/v1/cleanup-media?account=' + id,
  { method: 'POST', headers });

async function photo(t, owner, saved = false) {
  const [draft] = await api('/rest/v1/photo_drafts', server, 'POST', { account_id: owner.id });
  const path = draft.photo_path;
  t.after(() => api(bucket, server, 'DELETE', { prefixes: [path] }));
  assert.ok((await fetch(base + bucket + '/' + path, {
    method: 'POST', headers: { ...server, 'Content-Type': 'image/jpeg' }, body: jpeg,
  })).ok);
  if (saved) {
    await api('/rest/v1/garments', server, 'POST', {
      account_id: owner.id, draft_id: draft.id, name: 'Kazak', category: 'top', color: 'gray',
    });
  }
  return draft;
}

const exists = async draft => (await fetch(base + bucket + '/' + draft.photo_path, { headers: server })).ok;

test('yalnız dahili temizleyici süresi geçen kaydedilmemiş fotoğrafı kaldırır', async t => {
  const owner = await createAccount(t);
  const expired = await photo(t, owner);
  const saved = await photo(t, owner, true);
  const fresh = await photo(t, owner);
  await api(`/rest/v1/photo_drafts?id=in.(${expired.id},${saved.id})`, server, 'PATCH', {
    created_at: new Date(Date.now() - 25 * 3600000), expires_at: new Date(Date.now() - 3600000),
  });
  assert.ok([401, 403].includes((await run(owner.id, owner.headers)).status));
  for (const [name, args] of [['prepare_media_cleanup', {}], ['finish_media_cleanup', { removed: [] }]]) {
    const response = await fetch(base + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { ...owner.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner_id: owner.id, ...args }),
    });
    assert.ok([403, 404].includes(response.status));
  }
  assert.ok(await exists(expired));
  for (let i = 0; i < 2; i++) assert.equal((await run(owner.id)).status, 204);
  assert.deepEqual(await api('/rest/v1/photo_drafts?id=eq.' + expired.id, server), []);
  assert.equal(await exists(expired), false);
  assert.ok(await exists(saved));
  assert.ok(await exists(fresh));
  assert.deepEqual(await api('/rest/v1/photo_cleanup_jobs?account_id=eq.' + owner.id, server), []);
});

test('silinen parça fotoğrafı ve önceki denemede kaldırılmış dosyanın işi temizlenir', async t => {
  const owner = await createAccount(t);
  const first = await photo(t, owner, true);
  const second = await photo(t, owner, true);
  const jobs = '/rest/v1/photo_cleanup_jobs?account_id=eq.' + owner.id;
  t.after(() => api(jobs, server, 'DELETE'));
  for (const item of await api('/rest/v1/garments', owner.headers)) {
    await api('/rest/v1/rpc/delete_garment', owner.headers, 'POST', {
      garment_id: item.id, confirmed_favorite_ids: [],
    });
  }
  await api(bucket, server, 'DELETE', { prefixes: [first.photo_path] });
  assert.equal((await api(jobs, server)).length, 2);
  assert.equal((await run(owner.id)).status, 204);
  assert.equal(await exists(second), false);
  assert.deepEqual(await api(jobs, server), []);
  assert.equal((await api('/rest/v1/accounts', owner.headers)).length, 1);
});

test('hesap temizliği tüm fotoğrafları, Auth kullanıcısını ve bağlı kayıtları kaldırır', async t => {
  const owner = await createAccount(t);
  const saved = await photo(t, owner, true);
  const draft = await photo(t, owner);
  await api('/rest/v1/rpc/request_account_deletion', server, 'POST', { owner_id: owner.id });
  // Simulate a failed Storage operation and a worker restart with both files still present.
  const scope = { owner_id: owner.id };
  const pending = await api('/rest/v1/rpc/prepare_media_cleanup', server, 'POST', scope);
  assert.deepEqual(pending.sort(), [saved.photo_path, draft.photo_path].sort());
  assert.deepEqual(await api('/rest/v1/rpc/finish_media_cleanup', server, 'POST',
    { ...scope, removed: pending }), []);
  assert.deepEqual(await api('/rest/v1/accounts', owner.headers), []);
  assert.equal((await api('/rest/v1/photo_cleanup_jobs?account_id=eq.' + owner.id, server)).length, 2);
  assert.equal((await run(owner.id)).status, 204);
  assert.equal(await exists(saved), false);
  assert.equal(await exists(draft), false);
  assert.equal((await fetch(base + '/auth/v1/admin/users/' + owner.id, { headers: server })).status, 404);
  for (const table of ['account_cleanup_jobs', 'photo_cleanup_jobs', 'garments', 'photo_drafts']) {
    assert.deepEqual(await api('/rest/v1/' + table + '?account_id=eq.' + owner.id, server), []);
  }
  assert.equal((await run(owner.id)).status, 204);
});
