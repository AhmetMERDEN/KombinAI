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
  let request;
  let modelRows;
  const live = await rankOutfits(candidates, items, key, async (url, init) => {
    request = JSON.parse(init.body);
    const response = await fetch(url, init);
    const data = await response.clone().json();
    modelRows = JSON.parse(data.candidates[0].content.parts[0].text);
    return response;
  }, { weather: { tempC: 9, rain: true } });
  assert.doesNotMatch(JSON.stringify(request), /"(city|provinceId|province|lat|lon|latitude|longitude|weather)"\s*:/i);
  assert.deepEqual(JSON.parse(request.contents[0].parts[0].text), candidates.map(({ code, garmentIds }) => ({
    code, garments: garmentIds.map(id => {
      const { category, color, subtype } = items.find(item => item.id === id);
      return { category, color, subtype };
    }),
  })));
  assert.ok(Array.isArray(modelRows));
  assert.deepEqual(live.results.map(row => row.code).sort(), modelRows.map(row => row.code).sort());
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

test('hibrit eşitlikte tek canlı istek yalnız kod ve onaylı etiketleri taşır', async t => {
  const key = process.env.GEMINI_API_KEY?.trim();
  assert.ok(key, 'GEMINI_API_KEY eksik.');
  const labels = { category: 'one_piece', color: 'blue', subtype: 'dress', features: { pattern: 'solid' } };
  const items = [1, 2, 3].map(() => ({ ...labels, id: crypto.randomUUID(), name: 'Özel',
    city: 'Ankara', photoPath: 'private.jpg', history: ['private'], favorite: true }));
  const candidates = items.map(({ id }, i) => ({ code: 'C' + (i + 1), garmentIds: [id] }));
  let rows;
  const fetcher = t.mock.fn(async (url, init) => {
    const body = JSON.parse(init.body);
    const sent = JSON.parse(body.contents[0].parts[0].text);
    assert.deepEqual(sent.sort((a, b) => a.code.localeCompare(b.code)),
      candidates.map(({ code }) => ({ code, garments: [labels] })));
    assert.doesNotMatch(init.body, /Ankara|private|Özel|favorite|history|signalsByCode|photo|city|[a-f0-9]{8}-[a-f0-9]{4}/i);
    const reply = await fetch(url, init);
    const data = await reply.clone().json();
    rows = JSON.parse(data.candidates[0].content.parts[0].text);
    return reply;
  });
  const result = await rankOutfits(candidates, items, key, fetcher, {}, {
    rankingVersion: 2, signalsByCode: { C1: { favorite: 50 } },
  });
  assert.equal(fetcher.mock.callCount(), 1);
  assert.ok(rows?.length);
  assert.equal(result.results[0].code, rows[0].code);
  assert.equal(new Set(result.results.map(row => row.code)).size, 3);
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
