import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { compareGarment } from '../supabase/functions/_shared/catalog.ts';
import { api, base, createAccount, server } from './local-api.mjs';

function preparedPhoto(file) {
  const source = jpeg.decode(readFileSync(new URL(file, import.meta.url)));
  const step = Math.ceil(Math.max(source.width, source.height) / 1600);
  const width = Math.floor(source.width / step);
  const height = Math.floor(source.height / step);
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * source.width + x) * step * 4;
      data.writeUInt32LE(source.data.readUInt32LE(index), (y * width + x) * 4);
    }
  }
  return jpeg.encode({ width, height, data }, 85).data;
}

for (const [file, category] of [
  ['IMG_20261223_134203_144.jpg', 'top'],
  ['IMG_20261223_134244_027.jpg', 'top'],
  ['IMG_20261223_134303_507.jpg', 'bottom'],
]) {
  test(`Arka plan, Gemini ve tek kayıt • ${file}`, async t => {
    const owner = await createAccount(t);
    const draftId = crypto.randomUUID();
    const endpoint = `${base}/functions/v1/photo-intake?draftId=${draftId}&action=`;
    const body = preparedPhoto(file);
    const analyze = async () => {
      const response = await fetch(endpoint + 'analyze', {
        method: 'POST', body, headers: { ...owner.headers, 'Content-Type': 'image/jpeg',
          ...(file === 'IMG_20261223_134203_144.jpg' && { 'X-Studio-Mode': 'flat' }),
          'X-Photo-Analysis': 'gemini', 'X-Photo-Cleanup': 'catalog' },
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const result = await analyze();
    const [draft] = await api('/rest/v1/photo_drafts?id=eq.' + draftId, server);
    if (draft.uploaded) t.after(() => api('/storage/v1/object/wardrobe-photos', server, 'DELETE',
      { prefixes: [draft.photo_path] }));
    assert.equal(result.status, 'ready');
    assert.equal(result.labels.category, category);
    t.diagnostic(result.labels.name);
    // Both sleeves reach the side edges in the first fixture.
    const clipped = file === 'IMG_20261223_134203_144.jpg';
    let preview = body;
    if (clipped) {
      assert.equal(result.preview, undefined);
    } else {
      assert.ok(result.preview, 'Temizlenmiş önizleme eksik');
      preview = Buffer.from(result.preview, 'base64');
      const { data, width, height } = jpeg.decode(preview);
      const fallback = width === 900 && height === 1200;
      t.diagnostic(fallback ? 'Yerel kesim kullanıldı' : 'Gemini ürün görseli kullanıldı');
      if (process.env.REQUIRE_CATALOG_GENERATION === '1') assert.ok(!fallback, 'Üretim doğrulanamadı');
      assert.ok(Math.abs(width / height - 0.75) <= 0.025, 'Mağaza kadrajı eksik');
      for (const p of [0, width - 1, width * (height - 1), width * height - 1]) {
        assert.ok(data.subarray(p * 4, p * 4 + 3).every(value => value >= 190 && value < 252));
      }
      assert.ok(data.some(value => value < 150));
      if (process.env.VERIFY_CATALOG_PAIRS === '1') {
        const key = process.env.GEMINI_API_KEY;
        assert.ok(key?.trim(), 'GEMINI_API_KEY eksik');
        const different = preparedPhoto(category === 'top' ? 'IMG_20261223_134303_507.jpg' : 'IMG_20261223_134244_027.jpg');
        const signal = AbortSignal.timeout(60000);
        const review = await compareGarment(body, preview, key, signal);
        assert.ok(review, 'Gemini kaynak karşılaştırması yanıt vermedi');
        assert.equal(review.sameItem, true, 'Kaynak ile önizleme eşleşmedi');
        if (!fallback) assert.equal(review.presentation, true);
        const mismatch = await compareGarment(different, preview, key, signal);
        assert.ok(mismatch, 'Gemini farklı kıyafet karşılaştırması yanıt vermedi');
        assert.equal(mismatch.sameItem, false, 'Farklı kıyafet kabul edildi');
      }
    }
    assert.ok((await analyze()).preview === result.preview);
    const confirm = async () => {
      const response = await fetch(endpoint + 'confirm', { method: 'POST', headers: owner.headers });
      assert.equal(response.status, 200);
      return response.json();
    };
    const [first, second] = await Promise.all([confirm(), confirm()]);
    assert.equal(first.garment.id, second.garment.id);
    const stored = await fetch(base + '/storage/v1/object/authenticated/wardrobe-photos/' + first.garment.photoPath,
      { headers: owner.headers });
    assert.ok(preview.equals(Buffer.from(await stored.arrayBuffer())));
  });
}
