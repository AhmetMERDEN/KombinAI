import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';

const photos = [
  ['IMG_20261223_134203_144.jpg', 'top', /gri|bej|krem|antrasit|taş/i],
  ['IMG_20261223_134244_027.jpg', 'top', /beyaz|gri|ekru|krem/i],
  ['IMG_20261223_134303_507.jpg', 'bottom', /siyah|gri|antrasit|füme/i],
];

for (const [file, category, colors] of photos) {
  test(`Gemini fotoğrafı tanır: ${file}`, async t => {
    const key = process.env.GEMINI_API_KEY?.trim();
    assert.ok(key, 'GEMINI_API_KEY eksik. Sunucunun .env.local dosyasını kontrol edin.');
    // Yalnızca pikselleri yeniden kodla. EXIF ve yorumları modele gönderme.
    const { data, width, height } = jpeg.decode(readFileSync(new URL(file, import.meta.url)));
    const photo = jpeg.encode({ data, width, height }, 85).data;
    let status;
    let finishReason;
    const started = Date.now();
    const result = await analyzePhoto(photo, key, async (url, init) => {
      const response = await fetch(url, init);
      status = response.status;
      if (response.ok) {
        const data = await response.clone().json();
        finishReason = data.candidates?.[0]?.finishReason;
      }
      return response;
    });
    const elapsed = Date.now() - started;
    const detail = status ? `HTTP ${status}, ${finishReason ?? 'bitiş nedeni yok'}` : 'HTTP yanıtı yok';
    assert.equal(result.status, 'ready', `${detail}, ${elapsed} ms, sonuç ${result.status}`);
    assert.equal(result.labels.category, category);
    assert.match(result.labels.color.toLocaleLowerCase('tr'), colors);
    assert.ok(result.labels.subtype);
    t.diagnostic(`${result.labels.color} · ${result.labels.subtype}`);
  });
}
