import assert from 'node:assert/strict';
import { localPublishableKey, localSecretKey } from '../scripts/local-key.mjs';

export const base = 'http://127.0.0.1:54321';
export const client = { apikey: localPublishableKey() };
export const server = { apikey: localSecretKey() };

export async function api(path, headers, method = 'GET', data) {
  const response = await fetch(base + path, {
    method, headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, `${method} ${path.split('?')[0]} HTTP ${response.status}`);
  return response.json();
}

export async function createAccount(t) {
  const email = `photo-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { id } = await api('/auth/v1/admin/users', server, 'POST', { email, password, email_confirm: true });
  t.after(async () => {
    const response = await fetch(`${base}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: server });
    assert.ok(response.ok || response.status === 404);
  });
  async function login() {
    const session = await api('/auth/v1/token?grant_type=password', client, 'POST', { email, password });
    assert.equal(session.user.id, id);
    return { ...client, Authorization: `Bearer ${session.access_token}` };
  }
  return { id, headers: await login(), login };
}
