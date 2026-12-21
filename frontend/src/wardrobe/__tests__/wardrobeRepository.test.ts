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
  // @ts-expect-error Runtime guard for an incompatible category and subtype.
  await expect(updateGarment(session, item, { ...item, subtype: 'shirt' })).rejects.toThrow();
  await expect(getWardrobe({ ...session, expiresAt: 1 })).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
