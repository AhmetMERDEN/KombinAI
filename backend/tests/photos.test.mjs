import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { localPublishableKey, localSecretKey } from '../scripts/local-key.mjs';

const base = 'http://127.0.0.1:54321';
const objects = '/storage/v1/object';
const bucket = 'wardrobe-photos';
const jpeg = readFileSync(new URL('./sample.jpg', import.meta.url));
const client = { apikey: localPublishableKey() };
const server = { apikey: localSecretKey() };

async function api(path, headers, method = 'GET', data) {
  const response = await fetch(base + path, {
    method, headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, `${method} ${path.split('?')[0]} HTTP ${response.status}`);
  return response.json();
}

async function createAccount(t) {
  const email = `photo-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { id } = await api('/auth/v1/admin/users', server, 'POST', { email, password, email_confirm: true });
  t.after(() => api(`/auth/v1/admin/users/${id}`, server, 'DELETE'));
  async function login() {
    const session = await api('/auth/v1/token?grant_type=password', client, 'POST', { email, password });
    assert.equal(session.user.id, id);
    return { ...client, Authorization: `Bearer ${session.access_token}` };
  }
  return { id, headers: await login(), login };
}

function createDraft(owner) {
  return api('/rest/v1/photo_drafts', server, 'POST', {
    account_id: owner.id, expires_at: new Date(Date.now() + 3600000).toISOString(),
  }).then(([draft]) => draft);
}

function draftUrl(draft) {
  return `/rest/v1/photo_drafts?id=eq.${draft.id}&account_id=eq.${draft.account_id}`;
}

function upload(path, headers) {
  return fetch(`${base}${objects}/${bucket}/${path}`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
    body: jpeg,
  });
}

function download(path, headers) {
  return fetch(`${base}${objects}/authenticated/${bucket}/${path}`, { headers });
}

async function denied(request) {
  const response = await request;
  assert.ok([400, 401, 403, 404].includes(response.status), `Erişim engellenmedi: HTTP ${response.status}`);
}

async function expectPhoto(path, headers) {
  const response = await download(path, headers);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type')?.split(';')[0], 'image/jpeg');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), jpeg);
}

test('sahip taslağı yalnız süresi dolmadan indirir, yükleme veya imzalama yapamaz', async t => {
  const owner = await createAccount(t);
  const draft = await createDraft(owner);
  const path = draft.photo_path;
  try {
    await denied(upload(path, owner.headers));
    assert.ok((await upload(path, server)).ok);
    await expectPhoto(path, owner.headers);
    await denied(fetch(`${base}${objects}/sign/${bucket}/${path}`, {
      method: 'POST', headers: { ...owner.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 60 }),
    }));
    await api(draftUrl(draft), server, 'PATCH', {
      expires_at: new Date(Date.now() - 3600000).toISOString(),
      created_at: new Date(Date.now() - 7200000).toISOString(),
    });
    await denied(download(path, owner.headers));
  } finally {
    await api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [path] });
  }
});

test('etiketler ve dolap sürümü ikinci oturumda günceldir, başka hesap parçaya erişemez', async t => {
  const owner = await createAccount(t);
  const other = await createAccount(t);
  const [item] = await api('/rest/v1/garments', server, 'POST', {
    account_id: owner.id, name: 'Gömlek', category: 'top', color: 'white',
  });
  const wardrobe = `/rest/v1/accounts?id=eq.${owner.id}&select=id,version:wardrobe_version::text,garments(id,name,category,color,subtype,photoPath:photo_path,updatedAt:updated_at)&garments.order=updated_at.desc,id`;
  const garment = `/rest/v1/garments?account_id=eq.${owner.id}&id=eq.${item.id}`;
  const labels = { name: 'Lacivert ceket', category: 'outerwear', color: 'blue', subtype: 'jacket' };
  const [before] = await api(wardrobe, owner.headers);
  assert.deepEqual(await api(wardrobe, other.headers), []);
  assert.deepEqual(await api(garment, other.headers, 'PATCH', labels), []);
  const original = `${garment}&updated_at=eq.${encodeURIComponent(item.updated_at)}`;
  const [saved] = await api(original, owner.headers, 'PATCH', labels);
  assert.deepEqual(await api(original, await owner.login(), 'PATCH', { color: 'green' }), []);
  const [after] = await api(wardrobe, owner.headers);
  assert.equal(after.version, String(BigInt(before.version) + 1n));
  assert.deepEqual(after.garments, [{ id: item.id, ...labels, photoPath: item.photo_path, updatedAt: saved.updated_at }]);
  assert.deepEqual(await api(wardrobe, await owner.login()), [after]);
});

test('taslaktan parçaya geçişte fotoğraf yalnızca aktif sahibine açık kalır', async t => {
  const owner = await createAccount(t);
  const other = await createAccount(t);
  const draft = await createDraft(owner);
  const path = draft.photo_path;
  try {
    assert.ok((await upload(path, server)).ok);
    await expectPhoto(path, owner.headers);
    await denied(download(path, other.headers));
    const [item] = await api('/rest/v1/garments', server, 'POST', {
      account_id: owner.id, draft_id: draft.id, name: 'Gömlek', category: 'top', color: 'white',
    });
    assert.equal(item.photo_path, path);
    const deleted = await api(draftUrl(draft), server, 'DELETE');
    assert.equal(deleted.length, 1);
    await expectPhoto(path, owner.headers);
    await denied(download(path, other.headers));
    await denied(download(path, client));
    await denied(download(path, {}));
    await denied(fetch(`${base}${objects}/public/${bucket}/${path}`));
    await api(`/rest/v1/accounts?id=eq.${owner.id}`, server, 'PATCH', { status: 'deleting' });
    await denied(download(path, owner.headers));
    await expectPhoto(path, server);
  } finally {
    await api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [path] });
  }
});
