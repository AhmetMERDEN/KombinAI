import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';
import { isAnalysisOutput } from '../supabase/functions/_shared/domain.ts';

test('Gemini sentetik tişört için tek çağrıda yalnız izinli özellikler önerir', async t => {
  const key = process.env.GEMINI_API_KEY?.trim();
  assert.ok(key, 'GEMINI_API_KEY eksik.');
  const width = 320, height = 320;
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 40; y < 280; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.abs(x - width / 2);
      const sleeve = y < 125 && dx < 90 + (y - 40) * 0.65;
      if ((dx < 78 || sleeve) && Math.hypot(dx, y - 40) > 32) {
        data.writeUInt32BE(0x235abaff, (y * width + x) * 4);
      }
    }
  }
  const photo = jpeg.encode({ data, width, height }, 85).data;
  let raw;
  let status;
  const fetcher = t.mock.fn(async (url, init) => {
    const response = await fetch(url, init);
    status = response.status;
    if (response.ok) {
      const body = await response.clone().json();
      raw = JSON.parse(body.candidates[0].content.parts[0].text);
    }
    return response;
  });
  const result = await analyzePhoto(photo, key, fetcher);
  assert.equal(fetcher.mock.callCount(), 1);
  assert.equal(result.status, 'ready', `HTTP ${status ?? 'yanıtı yok'}, sonuç ${result.status}`);
  assert.equal(result.labels.category, 'top');
  assert.ok(raw.features && isAnalysisOutput(raw));
});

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
