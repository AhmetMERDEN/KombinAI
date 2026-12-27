import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { analyzePhoto } from '../supabase/functions/_shared/model.ts';
import { isAnalysisOutput } from '../supabase/functions/_shared/domain.ts';
import { rankOutfits } from '../supabase/functions/rank-outfits/ranking.ts';

test('aynı dolapta ters Gemini sırasına rağmen iş ve günlük seçimleri öne çıkar', async () => {
  const key = process.env.GEMINI_API_KEY?.trim();
  assert.ok(key, 'GEMINI_API_KEY eksik.');
  const items = ['shirt', 'trousers', 'tshirt', 'jeans'].map((subtype, i) => ({
    id: crypto.randomUUID(), category: i % 2 ? 'bottom' : 'top', color: i % 2 ? 'black' : 'white', subtype,
  }));
  const candidates = [
    { code: 'C1', garmentIds: [items[0].id, items[1].id] },
    { code: 'C2', garmentIds: [items[2].id, items[3].id] },
  ];
  const live = await rankOutfits(candidates, items, key);
  assert.equal(live.status, 'ready');
  assert.equal(live.results.length, 2);

  // Aynı canlı yanıtı iki seçim için de beklenen kod sonda olacak şekilde oynat.
  for (const [event, style, expected] of [['work', 'simple', 'C1'], ['daily', 'classic', 'C2']]) {
    const rows = live.results.toSorted((a, b) => Number(a.code === expected) - Number(b.code === expected));
    const fetcher = async () => Response.json({ candidates: [
      { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(rows) }] } },
    ] });
    const result = await rankOutfits(candidates, items, key, fetcher, { event, style });
    assert.deepEqual(result.results, [rows[1], rows[0]]);
    assert.equal(result.results[0].code, expected);
  }
});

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
