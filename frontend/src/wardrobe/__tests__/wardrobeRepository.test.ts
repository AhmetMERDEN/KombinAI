import type { Garment, GarmentFeatures } from '../../../../backend/supabase/functions/_shared/domain';
import { getWardrobe, updateGarment } from '../wardrobeRepository';

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.com', key: 'test-key' }));

const session = {
  userId: '00000000-0000-4000-8000-000000000001', accessToken: 'test', expiresAt: Date.now() + 3600000,
};
const item = {
  id: '11111111-1111-4111-8111-111111111111', updatedAt: '2026-12-21T12:00:00Z',
  photoPath: `${session.userId}/22222222-2222-4222-8222-222222222222.jpg`,
  name: 'Mont', category: 'outerwear', color: 'unknown', subtype: null,
} as const;

const request = jest.fn();
const originalFetch = globalThis.fetch;

beforeEach(() => { globalThis.fetch = request.mockReset(); });
afterEach(() => { globalThis.fetch = originalFetch; });

test('özellikleri okur, günceller ve boş nesneyle temizler', async () => {
  const saved = { ...item, features: { fit: 'regular' as const } };
  request.mockResolvedValueOnce({ ok: true, json: async () => [
    { id: session.userId, version: '2', garments: [saved] },
  ] });
  expect((await getWardrobe(session)).garments).toEqual([saved]);
  expect(request.mock.calls[0][0]).toContain(',features,');
  for (const features of [saved.features, {}]) {
    request.mockResolvedValueOnce({ ok: true, json: async () => [{ ...item, features }] });
    await updateGarment(session, item, { ...item, features });
    expect(JSON.parse(request.mock.calls.at(-1)[1].body).features).toEqual(features);
  }
});

test('eksik özellikleri korur, açık silmeyi ve iki mevsimi yenilemede geri okur', async () => {
  let stored: Garment = { ...item, features: { pattern: 'solid', fit: 'regular' } };
  request.mockImplementation(async (_, init) => {
    if (init.method === 'PATCH') {
      stored = { ...stored, ...JSON.parse(init.body) };
      return { ok: true, json: async () => [stored] };
    }
    return { ok: true, json: async () => [{ id: session.userId, version: '3', garments: [stored] }] };
  });
  await updateGarment(session, stored, item);
  expect(JSON.parse(request.mock.calls[0][1].body)).not.toHaveProperty('features');
  expect(stored.features?.fit).toBe('regular');
  const features: GarmentFeatures = { pattern: 'striped', seasons: ['spring', 'summer'] };
  await updateGarment(session, stored, { ...item, features });
  expect((await getWardrobe(session)).garments[0].features).toEqual(features);
  await updateGarment(session, stored, { ...item, features: {} });
  expect((await getWardrobe(session)).garments[0].features).toEqual({});
});

test('sürüm ve parçaları aynı sorguda kayıpsız okur', async () => {
  const snapshot = { version: '9007199254740993', garments: [item] };
  request.mockResolvedValue({ ok: true, json: async () => [{ id: session.userId, ...snapshot }] });
  expect(await getWardrobe(session)).toEqual(snapshot);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    expect.stringContaining(`accounts?id=eq.${session.userId}&select=id,version:wardrobe_version::text,garments(`),
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test' }) }),
  );
});

test('yalnız etiketleri yazar, bilinmeyen renk ve türe izin verir', async () => {
  request.mockResolvedValue({ ok: true, json: async () => [item] });
  expect(await updateGarment(session, item, item)).toEqual(item);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    name: 'Mont', category: 'outerwear', color: 'unknown', subtype: null,
  });
});

test('geçersiz ad, yanlış tür ve süresi dolmuş oturumla istek göndermez', async () => {
  await expect(updateGarment(session, item, { ...item, name: '   ' })).rejects.toThrow();
  await expect(updateGarment(session, item, { ...item, subtype: 'shirt' })).rejects.toThrow();
  await expect(getWardrobe({ ...session, expiresAt: 1 })).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
