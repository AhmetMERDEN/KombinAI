import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { api, base, client, createAccount, server } from './local-api.mjs';

const objects = '/storage/v1/object';
const bucket = 'wardrobe-photos';
const jpeg = readFileSync(new URL('./sample.jpg', import.meta.url));

test('otomatik temizleme için kaynak ve Gemini onayı gerekir, kota dolunca fotoğraf kaydetmez', async t => {
  const owner = await createAccount(t);
  const id = crypto.randomUUID();
  const endpoint = `${base}/functions/v1/photo-intake?action=analyze&draftId=${id}`;
  const headers = { ...owner.headers, 'Content-Type': 'image/jpeg', 'X-Photo-Cleanup': 'segment' };
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: jpeg })).status, 403);
  headers['X-Photo-Cleanup'] = 'catalog';
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: jpeg })).status, 403);
  headers['X-Photo-Analysis'] = 'gemini';
  assert.equal((await fetch(endpoint, {
    method: 'POST', headers: { ...headers, 'X-Studio-Mode': 'side' }, body: jpeg,
  })).status, 400);
  assert.equal((await fetch(endpoint, { method: 'POST', headers })).status, 400);
  await api('/rest/v1/photo_analysis_limits', server, 'POST', {
    account_id: owner.id, attempts: Array(20).fill(new Date().toISOString()),
  });
  const response = await fetch(endpoint, { method: 'POST', headers, body: jpeg });
  assert.equal((await response.json()).status, 'rate_limited');
  const [draft] = await api('/rest/v1/photo_drafts?id=eq.' + id, server);
  assert.equal(draft.uploaded, false);
});

test('taslak yüklemesi tekil, hesaba bağlı ve bırakılana kadar tekrar edilebilir', async t => {
  const owner = await createAccount(t);
  const other = await createAccount(t);
  const id = crypto.randomUUID();
  const send = (headers, body, action = 'analyze', draftId = id) =>
    fetch(`${base}/functions/v1/photo-intake?action=${action}&draftId=${draftId}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'image/jpeg' }, body,
    });
  assert.equal((await send(client, jpeg)).status, 401);
  assert.equal((await send(owner.headers, jpeg, 'analyze', 'bad')).status, 400);
  assert.equal((await send(owner.headers, Buffer.from([255,216,255,217]))).status, 415);
  assert.equal((await send(owner.headers, Buffer.alloc(5242881))).status, 413);
  assert.equal((await send(owner.headers)).status, 404);
  const responses = await Promise.all([send(owner.headers, jpeg), send(owner.headers, jpeg)]);
  const rows = await api('/rest/v1/photo_drafts?id=eq.' + id, server);
  assert.equal(rows.length, 1);
  const [draft] = rows;
  try {
    for (const response of responses) {
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.draftId, id);
      assert.equal(result.status, 'uploaded');
      assert.equal(result.labels, undefined);
    }
    assert.equal(Date.parse(draft.expires_at) - Date.parse(draft.created_at), 86400000);
    await expectPhoto(draft.photo_path, owner.headers);
    assert.equal((await send(other.headers, jpeg)).status, 404);
    const changed = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([255, 254, 0, 3, 65]), jpeg.subarray(2)]);
    assert.equal((await send(owner.headers, changed)).status, 404);
    assert.equal((await send(other.headers, undefined, 'discard')).status, 404);
    assert.equal((await (await send(owner.headers)).json()).status, 'uploaded');
    const quota = '/rest/v1/photo_analysis_limits?account_id=eq.' + owner.id;
    assert.deepEqual(await api(quota, server), []);
    // Fill the quota before requesting analysis so tests never need a live provider.
    await api('/rest/v1/photo_analysis_limits', server, 'POST', {
      account_id: owner.id, attempts: Array(19).fill(new Date().toISOString()),
    });
    const take = () => api('/rest/v1/rpc/take_photo_analysis', server, 'POST', { owner_id: owner.id });
    assert.deepEqual((await Promise.all([take(), take()])).sort(), [false, true]);
    const legacy = await send({ ...owner.headers, 'X-Photo-Analysis': 'openai' });
    assert.equal((await legacy.json()).status, 'uploaded');
    const limited = await send({ ...owner.headers, 'X-Photo-Analysis': 'gemini' });
    assert.equal((await limited.json()).status, 'rate_limited');
    assert.deepEqual(await api('/rest/v1/garments?account_id=eq.' + owner.id, server), []);
    assert.equal((await send(owner.headers, undefined, 'discard')).status, 200);
    assert.equal((await send(owner.headers, undefined, 'discard')).status, 200);
    assert.equal((await send(owner.headers, jpeg)).status, 404);
    await denied(download(draft.photo_path, owner.headers));
    const save = await fetch(base + '/rest/v1/garments', {
      method: 'POST', headers: { ...server, 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_id: owner.id, draft_id: id, name: 'Test', category: 'top', color: 'blue' }),
    });
    assert.equal(save.status, 409);
    assert.equal((await save.json()).code, '23503');
    await api(`/rest/v1/accounts?id=eq.${other.id}`, server, 'PATCH', { status: 'deleting' });
    assert.equal((await send(other.headers, jpeg, 'analyze', crypto.randomUUID())).status, 404);
  } finally {
    await api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [draft.photo_path] });
  }
});

test('yalnızca hazır taslak onaylanır, eşzamanlı onay ve tekrar tek fotoğraflı kayıt döndürür', async t => {
  const owner = await createAccount(t);
  const other = await createAccount(t);
  const id = crypto.randomUUID();
  const endpoint = action => `${base}/functions/v1/photo-intake?action=${action}&draftId=${id}`;
  const confirm = (headers, labels) => fetch(endpoint('confirm'), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: labels && JSON.stringify(labels),
  });
  const labels = { name: 'Kum Beji Eşofman Altı', category: 'bottom', color: 'Kum Beji', subtype: 'Eşofman Altı',
    features: { fit: 'loose', seasons: ['spring', 'fall'] } };
  const uploaded = await fetch(endpoint('analyze'), {
    method: 'POST', headers: { ...owner.headers, 'Content-Type': 'image/jpeg' }, body: jpeg,
  });
  assert.equal((await uploaded.json()).status, 'uploaded');
  const [draft] = await api('/rest/v1/photo_drafts?id=eq.' + id, server);
  const garments = '/rest/v1/garments?account_id=eq.' + owner.id;
  try {
    assert.equal((await confirm(client)).status, 401);
    assert.equal((await confirm(owner.headers, labels)).status, 404);
    assert.deepEqual(await api(garments, server), []);
    await api('/rest/v1/rpc/record_photo_analysis', server, 'POST', {
      owner_id: owner.id, draft_id: id, labels,
    });
    // Block real requests even if the cached result is accidentally ignored.
    await api('/rest/v1/photo_analysis_limits', server, 'POST', {
      account_id: owner.id, attempts: Array(20).fill(new Date().toISOString()),
    });
    const retry = await fetch(endpoint('analyze'), {
      method: 'POST', headers: { ...owner.headers, 'X-Photo-Analysis': 'gemini' },
    });
    assert.deepEqual((await retry.json()).labels, labels);
    assert.equal((await confirm(other.headers)).status, 404);
    for (const invalid of [{ category: null }, { subtype: 'boots' }, { features: { fit: 'invalid' } }, { photoPath: 'foreign' }, { name: '' }]) {
      assert.equal((await confirm(owner.headers, { ...labels, ...invalid })).status, 400);
    }
    const responses = await Promise.all([confirm(owner.headers), confirm(owner.headers)]);
    const [first, second] = await Promise.all(responses.map(async response => {
      assert.equal(response.status, 200);
      return response.json();
    }));
    assert.equal(first.draftId, id);
    assert.equal(first.status, 'confirmed');
    assert.deepEqual(second, first);
    assert.deepEqual(await (await confirm(owner.headers, { ...labels, name: 'Yeni' })).json(), first);
    assert.equal((await fetch(endpoint('discard'), { method: 'POST', headers: owner.headers })).status, 404);
    const rows = await api(garments, owner.headers);
    assert.equal(rows.length, 1);
    assert.deepEqual(first.garment, { ...labels, id: rows[0].id, updatedAt: rows[0].updated_at, photoPath: draft.photo_path });
    assert.equal(rows[0].photo_path, draft.photo_path);
    assert.equal(rows[0].name, labels.name);
    const [account] = await api('/rest/v1/accounts?id=eq.' + owner.id, owner.headers);
    assert.equal(account.wardrobe_version, 1);
    await expectPhoto(draft.photo_path, owner.headers);
    await denied(download(draft.photo_path, other.headers));
  } finally {
    await api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [draft.photo_path] });
  }
});

function createDraft(owner) {
  return api('/rest/v1/photo_drafts', server, 'POST', {
    account_id: owner.id, expires_at: new Date(Date.now() + 3600000).toISOString(),
  }).then(([draft]) => draft);
}

test('silme taslağı kapatır, fotoğraf işi Storage silme yanıtı kaybolsa da tekrarlanabilir', async t => {
  const owner = await createAccount(t);
  const draft = await createDraft(owner);
  const path = draft.photo_path;
  const jobs = '/rest/v1/photo_cleanup_jobs?account_id=eq.' + owner.id;
  const removePhoto = () => api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [path] });
  t.after(removePhoto);
  t.after(() => api(jobs, server, 'DELETE'));
  assert.ok((await upload(path, server)).ok);
  const labels = { name: 'Elbise', category: 'one_piece', color: 'blue' };
  await api(draftUrl(draft), server, 'PATCH', { uploaded: true, analysis_labels: labels });
  const confirm = () => api('/rest/v1/rpc/confirm_photo', server, 'POST', {
    owner_id: owner.id, draft_id: draft.id, corrections: null,
  });
  const item = await confirm();
  const remove = async ids => (await api('/rest/v1/rpc/delete_garment', owner.headers, 'POST', {
    garment_id: item.id, confirmed_favorite_ids: ids,
  }))[0];
  assert.deepEqual(await remove(null), { result: 'preview', favorites: [] });
  const second = await owner.login();
  const id = await api('/rest/v1/rpc/save_favorite', second, 'POST', { garment_ids: [item.id] });
  assert.deepEqual(await remove([]), { result: 'changed', favorites: [{ id, names: ['Elbise'] }] });
  await expectPhoto(path, second);
  assert.equal((await remove([id])).result, 'deleted');
  await denied(download(path, second));
  assert.equal(await confirm(), null);
  assert.deepEqual(await api('/rest/v1/rpc/list_favorites', second, 'POST', {}), []);
  assert.deepEqual(await api(jobs + '&select=photo_path', server), [{ photo_path: path }]);
  await removePhoto();
  assert.equal((await remove([id])).result, 'missing');
  assert.equal((await api(jobs, server)).length, 1);
  await removePhoto();
  await denied(download(path, server));
  assert.equal((await api(jobs, server, 'DELETE')).length, 1);
  assert.deepEqual(await api(jobs, server, 'DELETE'), []);
});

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
  const wardrobe = `/rest/v1/accounts?id=eq.${owner.id}&select=id,version:wardrobe_version::text,garments(id,name,category,color,subtype,features,photoPath:photo_path,updatedAt:updated_at)&garments.order=updated_at.desc,id`;
  const garment = `/rest/v1/garments?account_id=eq.${owner.id}&id=eq.${item.id}`;
  const labels = { name: 'Lacivert ceket', category: 'outerwear', color: 'blue', subtype: 'jacket',
    features: { pattern: 'striped' } };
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

test('ikinci oturum dolabı, favoriyi ve fotoğrafını yükler, kaldırma iki oturuma da yansır', async t => {
  const owner = await createAccount(t);
  const [item] = await api('/rest/v1/garments', server, 'POST', {
    account_id: owner.id, name: 'Elbise', category: 'one_piece', color: 'blue',
  });
  const list = headers => api('/rest/v1/rpc/list_favorites', headers, 'POST', {});
  try {
    assert.ok((await upload(item.photo_path, server)).ok);
    const id = await api('/rest/v1/rpc/save_favorite', owner.headers, 'POST', { garment_ids: [item.id] });
    const second = await owner.login();
    const wardrobe = await api('/rest/v1/garments?select=id,name,photo_path', second);
    assert.deepEqual(wardrobe, [{ id: item.id, name: 'Elbise', photo_path: item.photo_path }]);
    const favorites = await list(second);
    assert.equal(favorites.length, 1);
    assert.equal(favorites[0].id, id);
    const [piece] = favorites[0].garments;
    assert.equal(piece.id, item.id);
    assert.equal(piece.photo_path, item.photo_path);
    await expectPhoto(piece.photo_path, second);
    assert.deepEqual(await list(owner.headers), favorites);
    const removed = await fetch(base + '/rest/v1/rpc/remove_favorite', {
      method: 'POST', headers: { ...second, 'Content-Type': 'application/json' },
      body: JSON.stringify({ favorite_id: id }),
    });
    assert.ok(removed.ok);
    assert.deepEqual(await list(owner.headers), []);
    assert.deepEqual(await list(second), []);
    await expectPhoto(item.photo_path, owner.headers);
  } finally {
    await api(`${objects}/${bucket}`, server, 'DELETE', { prefixes: [item.photo_path] });
  }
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
