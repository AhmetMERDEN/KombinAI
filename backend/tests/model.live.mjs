import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';

test('gerçek model mavi gömleğin kategorisini ve rengini tanır', async () => {
  const key = process.env.GEMINI_API_KEY?.trim();
  assert.ok(key, 'GEMINI_API_KEY eksik. Sunucunun .env.local dosyasını kontrol edin.');
  const jpeg = readFileSync(new URL('./blue-shirt.jpg', import.meta.url));
  let status;
  const result = await analyzePhoto(jpeg, key, async (url, init) => {
    const response = await fetch(url, init);
    status = response.status;
    return response;
  });
  assert.equal(result.status, 'ready', status ? `Model yanıtı HTTP ${status}, sonuç ${result.status}` : 'Modele ulaşılamadı.');
  assert.equal(result.labels.category, 'top');
  assert.equal(result.labels.color, 'blue');
});
