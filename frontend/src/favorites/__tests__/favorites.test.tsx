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

test('öneriyi kaydeder, ikinci oturumda fotoğrafla açar ve kaldırınca kartı siler', async () => {
  const first = await open();
  expect(rpc).toHaveBeenCalledWith('list_favorites', expect.objectContaining({
    method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer first', apikey: 'test' }),
  }));
  await press('Kombin öner');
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
  expect(screen.queryByText('Kombini aç')).toBeNull();
});

test('öneride parça sırasından bağımsız eşleştirir, hatalı silmede yeniden denetir', async () => {
  rows = [saved];
  await open();
  await press('Kombin öner');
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
  expect(screen.getByText('Kombini aç')).toBeOnTheScreen();
});

test('geç gelen ilk liste güncel sonucu ezmez ve başka hesabın fotoğrafını göstermez', async () => {
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response([])); }));
  await open();
  rows = [saved];
  await press('Favoriler');
  await act(async () => finish());
  expect(screen.getByText('Kombini aç')).toBeOnTheScreen();
  rows = [{ id, garments: [{ ...saved.garments[0], photo_path: saved.garments[0].photo_path.replace(userId, id) }] }];
  await userEvent.setup().pullToRefresh(screen.getByTestId('favorites-list'));
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  expect(screen.queryByText('Kombini aç')).toBeNull();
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
  await press('Dolaba dön');
  expect(screen.getByText('Dolabında henüz parça yok.')).toBeOnTheScreen();
});

test('kayıt sürerken çift dokunma ve ekran geçişi aynı favoriyi ikinci kez yazmaz', async () => {
  await open();
  await press('Kombin öner');
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(id)); }));
  await press('Favoriye ekle');
  expect(screen.getByRole('button', { name: 'Favoriye ekle' })).toBeDisabled();
  await press('Favoriye ekle');
  await press('Dolaba dön');
  await press('Favoriler');
  rows = [saved];
  await act(async () => finish());
  expect(screen.getByText('Kombini aç')).toBeOnTheScreen();
  expect(rpc.mock.calls.filter(([name]) => name === 'save_favorite')).toHaveLength(1);
});

test('ekran değişirken başarısız olan kaydın hatası liste yenilenince kaybolmaz', async () => {
  await open();
  await press('Kombin öner');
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
