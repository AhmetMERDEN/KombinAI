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

  async function auth(path, body) {
    const response = await fetch(`http://127.0.0.1:54321/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, ...body }),
    });
    assert.ok(response.ok, `${path} HTTP ${response.status}`);
    return response.json();
  }

  async function verifyCode(subject, createUser) {
    await auth('otp', { create_user: createUser });
    const token = await readCode(email, subject);
    const session = await auth('verify', { type: 'email', token });
    assert.equal(session.user.email, email);
    return session.user.id;
  }

  const userId = await verifyCode('KombinAI doğrulama kodun', true);
  await wait(1100); // Yerel Auth aynı adrese saniyede bir kod gönderir.
  assert.equal(await verifyCode('KombinAI giriş kodun', false), userId);
});
