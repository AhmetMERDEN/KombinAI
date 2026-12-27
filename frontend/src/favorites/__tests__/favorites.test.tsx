import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { Account } from '../../../session';
import { WardrobeScreen } from '../../wardrobe/WardrobeScreen';

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null) }));

const userId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const garments = ['Gömlek', 'Kot'].map((name, i) => {
  const itemId = `33333333-3333-4333-8333-33333333333${i}`;
  return { id: itemId, name, category: i ? 'bottom' : 'top', color: 'blue', subtype: null,
    photoPath: `${userId}/${itemId}.jpg`, updatedAt: 'now' };
});
const saved = { id, garments: garments.map(({ photoPath, updatedAt, ...item }) =>
  ({ ...item, photo_path: photoPath, updated_at: updatedAt })).reverse() };
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const open = async (accessToken = 'first') => {
  const account = new Account({ userId, accessToken, expiresAt: Date.now() + 60000 });
  await render(<WardrobeScreen account={account} onLogout={jest.fn()} />);
  return account;
};
const original = globalThis.fetch;
const rpc = jest.fn();
const response = (value: unknown) => ({ ok: true, json: async () => value });
let rows: unknown[];
let wardrobe = garments;

beforeEach(() => {
  rows = [];
  wardrobe = garments;
  rpc.mockReset().mockImplementation(async (name, options) => {
    if (name === 'list_favorites') return response(rows);
    if (name === 'save_favorite') {
      expect(JSON.parse(options.body)).toEqual({ garment_ids: garments.map(item => item.id) });
      rows = [saved];
      return response(id);
    }
    if (name === 'remove_favorite') {
      expect(JSON.parse(options.body)).toEqual({ favorite_id: id });
      rows = [];
      return { ok: true, status: 204 };
    }
    throw new Error();
  });
  globalThis.fetch = jest.fn(async (url, options) => {
    const path = String(url);
    if (path.endsWith('/get_style')) return response(null);
    if (path.includes('/accounts?')) return response([{ id: userId, version: '1', garments: wardrobe }]);
    if (path.includes('/storage/')) return { ok: true, headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => Uint8Array.of(1).buffer };
    if (path.endsWith('/rank-outfits')) return response({ status: 'fallback' });
    return rpc(path.split('/rest/v1/rpc/')[1], options);
  });
});

afterEach(() => {
  globalThis.fetch = original;
  jest.restoreAllMocks();
});

test('parçayı yalnız güncel favori listesinin ikinci onayıyla siler ve önbelleği yeniler', async () => {
  const account = await open();
  await press('Gömlek');
  rpc.mockResolvedValueOnce(response([{ result: 'preview', favorites: [{ id, names: ['Gömlek', 'Kot'] }] }]));
  await press('Parçayı sil');
  expect(screen.getByText('Gömlek · Kot')).toBeOnTheScreen();
  expect(rpc).toHaveBeenLastCalledWith('delete_garment', expect.objectContaining({
    body: JSON.stringify({ garment_id: garments[0].id, confirmed_favorite_ids: null }),
  }));
  rpc.mockResolvedValueOnce(response([{ result: 'changed', favorites: [] }]));
  await press('Silmeyi onayla');
  expect(rpc).toHaveBeenLastCalledWith('delete_garment', expect.objectContaining({
    body: JSON.stringify({ garment_id: garments[0].id, confirmed_favorite_ids: [id] }),
  }));
  expect(screen.getByRole('alert')).toHaveTextContent('Favoriler değişti. Güncel listeyi kontrol edip yeniden onayla.');
  expect(screen.queryByText('Gömlek · Kot')).toBeNull();
  expect(screen.getByText('Bu parçayı içeren favorin yok.')).toBeOnTheScreen();
  expect(account.cache.photos?.has(garments[0].photoPath)).toBe(true);
  wardrobe = garments.slice(1);
  rpc.mockResolvedValueOnce(response([{ result: 'deleted', favorites: [] }]));
  await press('Silmeyi onayla');
  expect(rpc).toHaveBeenCalledWith('delete_garment', expect.objectContaining({
    body: JSON.stringify({ garment_id: garments[0].id, confirmed_favorite_ids: [] }),
  }));
  expect(rpc).toHaveBeenLastCalledWith('list_favorites', expect.anything());
  expect(account.cache.photos?.has(garments[0].photoPath)).toBe(false);
  expect(screen.queryByRole('button', { name: 'Gömlek' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Kot' })).toBeOnTheScreen();
});

test('silme sonrası favoriler yenilenirken eski kombin açılmaz', async () => {
  rows = [saved];
  await open();
  await press('Gömlek');
  rpc.mockResolvedValueOnce(response([{ result: 'preview', favorites: [{ id, names: ['Gömlek', 'Kot'] }] }]));
  await press('Parçayı sil');
  wardrobe = garments.slice(1);
  let finish!: () => void;
  const pending = new Promise(resolve => { finish = () => resolve(response([])); });
  rpc.mockResolvedValueOnce(response([{ result: 'deleted', favorites: [] }]))
    .mockReturnValue(pending);
  await press('Silmeyi onayla');
  await press('Favoriler');
  expect(screen.queryByRole('button', { name: 'Kombini aç' })).toBeNull();
  expect(screen.getByText('Favoriler yükleniyor…')).toBeOnTheScreen();
  await act(async () => finish());
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
});

test('silme yanıtı kaybolduğunda vazgeçmek güncel dolabı ve favorileri getirir', async () => {
  const account = await open();
  await press('Gömlek');
  rpc.mockResolvedValueOnce(response([{ result: 'preview', favorites: [] }]));
  await press('Parçayı sil');
  wardrobe = garments.slice(1);
  rpc.mockRejectedValueOnce(new TypeError());
  await press('Silmeyi onayla');
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  await press('Vazgeç');
  expect(screen.queryByText('Parça ayrıntıları')).toBeNull();
  expect(screen.getByText('1 parça')).toBeOnTheScreen();
  expect(rpc).toHaveBeenLastCalledWith('list_favorites', expect.anything());
  expect(account.cache.photos?.has(garments[0].photoPath)).toBe(false);
});

test('önizleme başarısızsa silmeyi engeller, vazgeçince parça ayrıntılarına döner', async () => {
  await open();
  await press('Gömlek');
  rpc.mockResolvedValueOnce({ ok: false, status: 503 });
  await press('Parçayı sil');
  expect(screen.queryByText('Silmeyi onayla')).toBeNull();
  rpc.mockResolvedValueOnce(response([{ result: 'preview', favorites: [] }]));
  await press('Tekrar dene');
  await press('Vazgeç');
  expect(screen.getByText('Parça ayrıntıları')).toBeOnTheScreen();
  expect(rpc.mock.calls.filter(([name]) => name === 'delete_garment')).toHaveLength(2);
});

test('öneriyi kaydeder, ikinci oturumda fotoğrafla açar ve kaldırınca kartı siler', async () => {
  const first = await open();
  expect(rpc).toHaveBeenCalledWith('list_favorites', expect.objectContaining({
    method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer first', apikey: 'test' }),
  }));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  await press('Favoriye ekle');
  expect(screen.getByText('Favoriden çıkar')).toBeOnTheScreen();
  first.close();
  await screen.unmount();

  await open('second');
  expect(screen.getByLabelText('Kot fotoğrafı')).toBeOnTheScreen();
  await press('Favoriler');
  expect(rpc).toHaveBeenLastCalledWith('list_favorites', expect.objectContaining({
    headers: expect.objectContaining({ Authorization: 'Bearer second' }),
  }));
  await press('Kombini aç');
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toBeOnTheScreen();
  expect(screen.getByText('Alt · Mavi')).toBeOnTheScreen();
  await press('Favoriden çıkar');
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Kombini aç' })).toBeNull();
});

test('öneride parça sırasından bağımsız eşleştirir, hatalı silmede yeniden denetir', async () => {
  rows = [saved];
  await open();
  await press('Kombin öner');
  await press('Seçmeden devam et');
  rpc.mockResolvedValueOnce({ ok: false, status: 503 });
  await press('Favoriden çıkar');
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  await press('Favoriden çıkar');
  expect(screen.getByText('Favoriye ekle')).toBeOnTheScreen();
  expect(rows).toEqual([]);
});

test('odakta ve aşağı çekince yeniler, başka cihazdan silinen açık ayrıntıyı kapatır', async () => {
  const events = jest.spyOn(AppState, 'addEventListener');
  await open();
  rows = [saved];
  await press('Favoriler');
  await press('Kombini aç');
  rows = [];
  const active = events.mock.calls.filter(([event]) => event === 'change').at(-1)![1];
  await act(async () => active('active'));
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
  rows = [saved];
  await userEvent.setup().pullToRefresh(screen.getByTestId('favorites-list'));
  expect(screen.getByRole('button', { name: 'Kombini aç' })).toBeOnTheScreen();
});

test('geç gelen ilk liste güncel sonucu ezmez ve başka hesabın fotoğrafını göstermez', async () => {
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response([])); }));
  await open();
  rows = [saved];
  await press('Favoriler');
  await act(async () => finish());
  expect(screen.getByRole('button', { name: 'Kombini aç' })).toBeOnTheScreen();
  rows = [{ id, garments: [{ ...saved.garments[0], photo_path: saved.garments[0].photo_path.replace(userId, id) }] }];
  await userEvent.setup().pullToRefresh(screen.getByTestId('favorites-list'));
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Kombini aç' })).toBeNull();
  rows = [];
  await press('Tekrar dene');
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
});

test('ayrıntıdan listeye ve dolaba dönünce diğer oturumdaki değişiklikleri yükler', async () => {
  rows = [saved];
  await open();
  await press('Favoriler');
  await press('Kombini aç');
  rows = [];
  await press('Favorilere dön');
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
  wardrobe = [];
  await press('Dolabım');
  expect(screen.getByText('Dolabında henüz parça yok.')).toBeOnTheScreen();
});

test('kayıt sürerken çift dokunma ve ekran geçişi aynı favoriyi ikinci kez yazmaz', async () => {
  await open();
  await press('Kombin öner');
  await press('Seçmeden devam et');
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(id)); }));
  await press('Favoriye ekle');
  expect(screen.getByRole('button', { name: 'Favoriye ekle' })).toBeDisabled();
  await press('Favoriye ekle');
  await press('Dolaba dön');
  await press('Favoriler');
  rows = [saved];
  await act(async () => finish());
  expect(screen.getByRole('button', { name: 'Kombini aç' })).toBeOnTheScreen();
  expect(rpc.mock.calls.filter(([name]) => name === 'save_favorite')).toHaveLength(1);
});

test('ekran değişirken başarısız olan kaydın hatası liste yenilenince kaybolmaz', async () => {
  await open();
  await press('Kombin öner');
  await press('Seçmeden devam et');
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ ok: false, status: 503 }); }));
  await press('Favoriye ekle');
  await press('Dolaba dön');
  await press('Favoriler');
  await act(async () => finish());
  expect(screen.getByRole('alert')).toHaveTextContent('Favori güncellenemedi. Tekrar dene.');
  expect(screen.getByText('Henüz favorin yok.')).toBeOnTheScreen();
});

test('fotoğraf hatasından sonra aynı yolu yenileyince fotoğrafı gösterir', async () => {
  await open();
  rows = [saved];
  await press('Favoriler');
  await fireEvent(screen.getByLabelText('Kot fotoğrafı'), 'error');
  expect(screen.getByText('Fotoğraf yüklenemedi')).toBeOnTheScreen();
  await userEvent.setup().pullToRefresh(screen.getByTestId('favorites-list'));
  expect(screen.getByLabelText('Kot fotoğrafı')).toBeOnTheScreen();
});

test('sekmeler gerçek parça, kategori ve kayıtlı kombin sayılarını gösterir', async () => {
  rows = [saved];
  await open();
  expect(screen.getByText('2 kategori')).toBeOnTheScreen();
  await press('Üst');
  expect(screen.queryByRole('button', { name: 'Kot' })).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Kombinler' }));
  expect(screen.getByText('Gardırobunda 1 kombin var')).toBeOnTheScreen();
  await press('Liste görünümü');
  expect(screen.getByText('2 parça')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('tab', { name: 'Parçalar' }));
  expect(screen.getByRole('button', { name: 'Üst' })).toHaveProp('accessibilityState', { selected: true });
});

test('kombinleri parça sayısına göre süzer ve tümünü tekrar gösterir', async () => {
  rows = [saved, { ...saved, id: userId, garments: saved.garments.slice(0, 1) }];
  await open();
  await press('Favoriler');
  await press('2 parçalı');
  expect(screen.getByText('Kot · Gömlek')).toBeOnTheScreen();
  expect(screen.queryByText('1 parça')).toBeNull();
  await press('Tümü');
  expect(screen.getAllByRole('button', { name: 'Kombini aç' })).toHaveLength(2);
});
