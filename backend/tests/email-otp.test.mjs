import assert from 'node:assert/strict';
import { localPublishableKey } from '../scripts/local-key.mjs';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

const mailpit = 'http://127.0.0.1:54324/api/v1';

async function readCode(email, subject) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const inbox = await fetch(`${mailpit}/messages`).then(res => res.json());
    const message = inbox.messages.find(item =>
      item.Subject === subject && item.To.some(to => to.Address === email)
    );
    if (message) {
      const { HTML } = await fetch(`${mailpit}/message/${message.ID}`).then(res => res.json());
      assert.ok(!/href\s*=|https?:\/\//i.test(HTML), 'E-postada bağlantı var');
      const codes = HTML.match(/\b\d{6}\b/g);
      assert.equal(codes?.length, 1, 'Tek bir altı haneli kod bekleniyor');
      return codes[0];
    }
    await wait(300);
  }
  assert.fail(`Mailpit iletisi bulunamadı: ${subject}`);
}

test('Mailpit kayıt ve giriş için bağlantısız, geçerli kod teslim eder', async () => {
  const key = localPublishableKey();
  const email = `otp-${crypto.randomUUID()}@example.com`;

  async function auth(path, body, expectedStatus = 200) {
    const response = await fetch(`http://127.0.0.1:54321/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, ...body }),
    });
    assert.equal(response.status, expectedStatus, `${path} HTTP ${response.status}`);
    return response.json();
  }

  async function verifyCode(subject) {
    await auth('otp', { create_user: true });
    const token = await readCode(email, subject);
    const wrongToken = token === '000000' ? '111111' : '000000';
    const rejected = await auth('verify', { type: 'email', token: wrongToken }, 403);
    assert.equal(rejected.error_code, 'otp_expired');
    assert.equal(rejected.access_token, undefined);
    const session = await auth('verify', { type: 'email', token });
    assert.equal(session.user.email, email);
    assert.ok(session.access_token && session.expires_in > 0);
    return session.user.id;
  }

  const userId = await verifyCode('KombinAI doğrulama kodun');
  await wait(1100); // Yerel Auth aynı adrese saniyede bir kod gönderir.
  assert.equal(await verifyCode('KombinAI giriş kodun'), userId);
});
