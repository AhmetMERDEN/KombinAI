import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import App from '../App';
import * as storage from 'expo-secure-store';
import { Account } from '../session';

let saved: string | null;
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const email = 'test@example.com';
const request = jest.fn();
const originalFetch = globalThis.fetch;
jest.mock('../src/rpc', () => ({ rpc: async () => null }));
jest.mock('../src/favorites/favoriteRepository', () => ({ listFavorites: async () => [] }));
jest.mock('../supabaseConfig', () => ({ url: 'https://example.com', key: 'test-key' }));

beforeEach(() => {
  saved = null;
  jest.mocked(storage.getItemAsync).mockImplementation(async () => saved);
  jest.mocked(storage.setItemAsync).mockImplementation(async (_, value) => { saved = value; });
  jest.mocked(storage.deleteItemAsync).mockImplementation(async () => { saved = null; });
  globalThis.fetch = request.mockReset();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function response(body = {}, status = 200) {
  return { ok: status === 200, status, json: async () => body };
}

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const enter = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

async function start() {
  await render(<App />);
  expect(screen.queryByText('Dolabım')).toBeNull();
  await enter('E-posta adresi', ' Test@example.com ');
  await press('Kod gönder');
}

const session = { userId: 'a', accessToken: 'test', expiresAt: Date.now() + 3600000 };

const ownerId = '00000000-0000-0000-0000-000000000001';
const path = `${ownerId}/11111111-1111-4111-8111-111111111111.jpg`;
const bytes = new Uint8Array([255, 216, 255, 217]);
const photo = { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => bytes.buffer };
const item = {
  id: '22222222-2222-4222-8222-222222222222', name: 'Gömlek', category: 'top',
  color: 'white', subtype: 'shirt', photoPath: path, updatedAt: '2026-12-21T10:00:00Z',
};
const owner = { ...session, userId: ownerId };
const wardrobe = { id: ownerId, version: '1', garments: [item] };
const dress = { ...item, name: 'Elbise', category: 'one_piece', subtype: 'dress' };

test('hesap silme onay ister, hata sonrası tekrar denenir ve kabul edilince oturumu temizler', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce(response({}, 503)).mockResolvedValueOnce({ ok: true, status: 202 });
  await render(<App />);
  await press('Hesap');
  await press('Hesabımı sil');
  await press('Vazgeç');
  expect(request).toHaveBeenCalledTimes(2);
  await press('Hesabımı sil');
  await press('Silmeyi onayla');
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  expect(saved).not.toBeNull();
  await press('Silmeyi onayla');
  const [url, init] = request.mock.calls[3];
  expect(url).toBe('https://example.com/functions/v1/delete-account');
  expect(init.method).toBe('POST');
  expect(init.headers.Authorization).toBe('Bearer test');
  expect(init.body).toBeUndefined();
  expect(saved).toBeNull();
  expect(screen.getByText('Kod gönder')).toBeOnTheScreen();
  expect(screen.queryByText('Gömlek')).toBeNull();
});

test('başka cihazda silinen hesap yenilemede kapanır', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce(response([]));
  await render(<App />);
  await userEvent.setup().pullToRefresh(screen.getByTestId('wardrobe-list'));
  expect(saved).toBeNull();
  expect(screen.getByText('Kod gönder')).toBeOnTheScreen();
});

test('yenilemede bağlantı kesilirse son dolap sürümünü kullanır, çıkıştan sonra yeni hesaba taşımaz', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([{ ...wardrobe, garments: [dress] }])).mockResolvedValueOnce(photo)
    .mockRejectedValue(new TypeError('offline'));
  await render(<App />);
  await userEvent.setup().pullToRefresh(screen.getByTestId('wardrobe-list'));
  expect(screen.getByText(/Son yüklenen dolap/)).toBeOnTheScreen();
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(JSON.parse(request.mock.calls[3][1].body).version).toBe('1');
  expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
  expect(screen.getByLabelText('Elbise fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,/9j/2Q==' });
  await press('Dolaba dön');
  await press('Hesap');
  await press('Çıkış yap');
  request.mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ user: { id: item.id }, access_token: 'other', expires_in: 3600 }));
  await enter('E-posta adresi', email);
  await press('Kod gönder');
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.getByText('Dolabın yüklenemedi.')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Elbise fotoğrafı')).toBeNull();
  expect(screen.queryByText('Temel öneri')).toBeNull();
  expect(screen.queryByText('Kombin öner')).toBeNull();
});

test('sürüm çakışmasından sonra yenileme başarısızsa eski dolaba dönmez', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([{ ...wardrobe, garments: [dress] }])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce(response({}, 409)).mockRejectedValue(new TypeError('offline'));
  await render(<App />);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText('Dolabın yüklenemedi.')).toBeOnTheScreen();
  expect(screen.queryByText('Elbise')).toBeNull();
});

test('dolap erişimi reddedildiğinde önbelleği tekrar denemede de göstermez', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce(response({}, 403)).mockRejectedValue(new TypeError('offline'));
  await render(<App />);
  await userEvent.setup().pullToRefresh(screen.getByTestId('wardrobe-list'));
  await press('Tekrar dene');
  expect(screen.queryByText('Gömlek')).toBeNull();
  expect(screen.queryByText('Kombin öner')).toBeNull();
});

test('dolap yanıtı okunurken bağlantı koparsa son doğrulanan sürümü gösterir', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce({ ok: true, json: async () => { throw new TypeError('offline'); } });
  await render(<App />);
  await userEvent.setup().pullToRefresh(screen.getByTestId('wardrobe-list'));
  expect(screen.getByText('Gömlek')).toBeOnTheScreen();
  expect(screen.getByText(/Son yüklenen dolap/)).toBeOnTheScreen();
});

test('fotoğrafı indiremese de temel öneride parça adını gösterir', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([{ ...wardrobe, garments: [dress] }]))
    .mockRejectedValue(new TypeError('offline'));
  await render(<App />);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
  expect(screen.getByText('Elbise')).toBeOnTheScreen();
  expect(screen.getByText('Fotoğraf yüklenemedi')).toBeOnTheScreen();
});

test('görüntülenemeyen fotoğrafı önbellekten çıkarır ve yenilemede yeniden indirir', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo)
    .mockResolvedValueOnce(response([wardrobe]))
    .mockResolvedValueOnce({ ...photo, arrayBuffer: async () => Uint8Array.of(1).buffer });
  await render(<App />);
  await fireEvent(screen.getByLabelText('Gömlek fotoğrafı'), 'error');
  expect(screen.getByText('Fotoğraf yüklenemedi')).toBeOnTheScreen();
  await userEvent.setup().pullToRefresh(screen.getByTestId('wardrobe-list'));
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,AQ==' });
});

test('dolap yüklenirken, hata verdiğinde ve boşken doğru durumu gösterir', async () => {
  saved = JSON.stringify(owner);
  let finish!: () => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response({}, 503)); }))
    .mockResolvedValueOnce(response([{ ...wardrobe, garments: [] }]));
  await render(<App />);
  expect(screen.getByText('Dolabın yükleniyor…')).toBeOnTheScreen();
  await act(async () => finish());
  expect(screen.getByText('Dolabın yüklenemedi.')).toBeOnTheScreen();
  await press('Tekrar dene');
  expect(screen.getByText('Dolabında henüz parça yok.')).toBeOnTheScreen();
});

test('fotoğraflı parçayı düzenler, sunucudan yeniler ve yeniden açıldığında güncel etiketleri gösterir', async () => {
  saved = JSON.stringify(owner);
  const labels = { name: 'Kot ceket', category: 'outerwear', color: 'blue', subtype: 'jacket' };
  const updated = { ...item, ...labels };
  const next = response([{ ...wardrobe, version: '2', garments: [updated] }]);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(photo);
  await render(<App />);
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,/9j/2Q==' });
  await press('Gömlek');
  expect(screen.getByLabelText('Parça adı')).toHaveDisplayValue('Gömlek');
  expect(screen.getByText('Üst')).toBeOnTheScreen();
  expect(screen.getByText('Beyaz')).toBeOnTheScreen();
  await enter('Parça adı', '   ');
  expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
  await enter('Parça adı', ' Kot ceket ');
  await press('Kategori, Üst');
  await press('Dış giyim');
  await press('Tür, Bilinmiyor');
  await press('Ceket');
  await press('Renk, Beyaz');
  await press('Mavi');
  request.mockResolvedValueOnce(response([updated])).mockResolvedValueOnce(next).mockResolvedValueOnce(photo);
  await press('Kaydet');
  const [endpoint, options] = request.mock.calls.find(([, init]) => init.method === 'PATCH');
  expect(endpoint).toContain(`account_id=eq.${ownerId}&id=eq.${item.id}`);
  expect(endpoint).toContain(`&updated_at=eq.${encodeURIComponent(item.updatedAt)}`);
  expect(options.headers.Authorization).toBe('Bearer test');
  expect(JSON.parse(options.body)).toEqual(labels);
  expect(screen.getByText('Kot ceket')).toBeOnTheScreen();
  await screen.unmount();
  request.mockReset().mockResolvedValueOnce(next).mockResolvedValueOnce(photo);
  await render(<App />);
  await press('Kot ceket');
  expect(screen.getByText('Mavi')).toBeOnTheScreen();
  expect(screen.getByText('Ceket')).toBeOnTheScreen();
  await enter('Parça adı', 'Kaydedilmedi');
  await press('Vazgeç');
  expect(screen.getByText('Kot ceket')).toBeOnTheScreen();
  expect(request).toHaveBeenCalledTimes(2);
});

test('kart açıldıktan sonra gelen fotoğrafı ayrıntıda gösterir', async () => {
  saved = JSON.stringify(owner);
  let finish!: () => void;
  request.mockResolvedValueOnce(response([wardrobe]))
    .mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(photo); }));
  await render(<App />);
  await press('Gömlek');
  await act(async () => finish());
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toBeOnTheScreen();
});

test('önceki oturumun geç yüklenen dolabını yeni hesapta göstermez', async () => {
  saved = JSON.stringify(owner);
  let finish!: () => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response([wardrobe])); }))
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ user: { id: item.id }, access_token: 'other', expires_in: 3600 }))
    .mockResolvedValueOnce(response([{ id: item.id, version: '0', garments: [] }]));
  await render(<App />);
  await press('Hesap');
  await press('Çıkış yap');
  await enter('E-posta adresi', email);
  await press('Kod gönder');
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  await act(async () => finish());
  expect(screen.getByText('Dolabında henüz parça yok.')).toBeOnTheScreen();
  expect(request).toHaveBeenCalledTimes(4);
});

test('başka hesaptan gelen dolabı ve fotoğrafı göstermez', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([{ ...wardrobe, id: item.id }]))
    .mockResolvedValueOnce(response([{ ...wardrobe, garments: [{ ...item, photoPath: path.replace(ownerId, item.id) }] }]));
  await render(<App />);
  expect(screen.getByText('Dolabın yüklenemedi.')).toBeOnTheScreen();
  await press('Tekrar dene');
  expect(screen.queryByText('Gömlek')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

test('fotoğraf hatası düzenlemeyi engellemez, başarısız kayıtta form korunur', async () => {
  saved = JSON.stringify(owner);
  request.mockResolvedValueOnce(response([wardrobe])).mockResolvedValueOnce(response({}, 403))
    .mockResolvedValueOnce(response([]));
  await render(<App />);
  expect(screen.getByText('Fotoğraf yüklenemedi')).toBeOnTheScreen();
  await press('Gömlek');
  await enter('Parça adı', 'Yeni ad');
  await press('Kaydet');
  expect(screen.getByText(/Kaydedilemedi/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Parça adı')).toHaveDisplayValue('Yeni ad');
  request.mockResolvedValueOnce(response([{ ...wardrobe, version: '2', garments: [{ ...item, name: 'Son ad' }] }]))
    .mockResolvedValueOnce(photo);
  await press('Değişiklikleri bırak ve yenile');
  expect(screen.getByText('Son ad')).toBeOnTheScreen();
});

test('fotoğrafı etkin hesabın oturumuyla indirir ve çıkışta temizler', async () => {
  const account = new Account({ ...session, userId: ownerId });
  request.mockResolvedValueOnce(photo);
  const show = jest.fn();
  await account.loadPhoto(path, show);
  expect(request).toHaveBeenCalledWith(
    `https://example.com/storage/v1/object/authenticated/wardrobe-photos/${path}`,
    expect.objectContaining({ headers: expect.objectContaining({ apikey: 'test-key', Authorization: 'Bearer test' }) }),
  );
  expect(show).toHaveBeenCalledWith(bytes);
  expect(account.cache.photos?.get(path)).toEqual(bytes);
  account.close();
  expect(account.cache.photos).toBeUndefined();
});

test('başka hesap, geçersiz yol ve kapalı oturum için istek göndermez', async () => {
  const account = new Account({ ...session, userId: ownerId });
  for (const invalid of [path.replace(ownerId, '22222222-2222-4222-8222-222222222222'),
    `${ownerId}/../${path}`, `${path}?download`, 'https://example.org/photo.jpg']) {
    await expect(account.loadPhoto(invalid, jest.fn())).rejects.toThrow();
  }
  const invalidOwner = new Account({ ...session, userId: '..' });
  await expect(invalidOwner.loadPhoto(path.replace(ownerId, '..'), jest.fn())).rejects.toThrow();
  account.close();
  await account.loadPhoto(path, jest.fn());
  expect(request).not.toHaveBeenCalled();
});

test('fotoğraf önbelleği 24 MiB sınırında en son kullanılanları tutar', async () => {
  const account = new Account(owner);
  const buffer = new ArrayBuffer(5 * 1024 * 1024);
  request.mockResolvedValue({ ...photo, arrayBuffer: async () => buffer });
  const paths = [1, 2, 3, 4, 5].map(n => path.replace('1.jpg', n + '.jpg'));
  for (const index of [0, 1, 2, 3, 0, 4]) await account.loadPhoto(paths[index], jest.fn());
  expect(request).toHaveBeenCalledTimes(5);
  expect([...account.cache.photos!.keys()]).toEqual([paths[2], paths[3], paths[0], paths[4]]);
});

test('parça silindikten sonra gelen fotoğraf önbelleğe geri dönmez', async () => {
  const account = new Account(owner);
  const show = jest.fn();
  request.mockResolvedValueOnce(photo);
  const late = account.loadPhoto(path, show);
  account.invalidatePhoto(path);
  await late;
  expect(show).not.toHaveBeenCalled();
  expect(account.cache.photos?.get(path)).toBeUndefined();
});

test('JPEG olmayan yanıtı fotoğraf olarak saklamaz', async () => {
  const account = new Account({ ...session, userId: ownerId });
  request.mockResolvedValueOnce({ ...photo, headers: { get: () => 'text/html' } });
  await expect(account.loadPhoto(path, jest.fn())).rejects.toThrow('Fotoğraf indirilemedi.');
  expect(account.cache.photos).toBeUndefined();
});

test('erişim reddedildiğinde ya da çıkıştan sonra gelen fotoğrafı göstermez', async () => {
  const account = new Account({ ...session, userId: ownerId });
  const show = jest.fn();
  request.mockResolvedValueOnce(response({}, 403)).mockResolvedValueOnce(photo);
  await expect(account.loadPhoto(path, show)).rejects.toThrow('Fotoğraf indirilemedi.');
  const late = account.loadPhoto(path, show);
  account.close();
  await late;
  expect(show).not.toHaveBeenCalled();
  expect(account.cache.photos).toBeUndefined();
});

test('yeniden açılışta oturumu yükler, çıkıştan sonra giriş ekranında kalır', async () => {
  request.mockResolvedValueOnce(response()).mockResolvedValueOnce(response({
    user: { id: 'a' }, access_token: 'test', expires_in: 3600,
  }));
  await start();
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  await screen.unmount();
  await render(<App />);
  expect(screen.getByText('Dolabım')).toBeOnTheScreen();
  await press('Hesap');
  await press('Çıkış yap');
  expect(screen.getByLabelText('E-posta adresi')).toHaveDisplayValue('');
  expect(saved).toBeNull();
  await screen.unmount();
  await render(<App />);
  expect(screen.queryByText('Dolabım')).toBeNull();
  expect(request.mock.calls.map(([url]) => url.split('?')[0])).toEqual([
    'https://example.com/auth/v1/otp', 'https://example.com/auth/v1/verify',
    'https://example.com/rest/v1/accounts', 'https://example.com/rest/v1/accounts',
  ]);
});

test.each(['{', '{}', JSON.stringify({ ...session, expiresAt: 1 })])('geçersiz kaydı siler (%#)', async value => {
  saved = value;
  await render(<App />);
  expect(screen.getByLabelText('E-posta adresi')).toBeOnTheScreen();
  expect(saved).toBeNull();
});

test('oturum süresi dolunca kaydı siler ve girişe döner', async () => {
  jest.useFakeTimers();
  try {
    saved = JSON.stringify({ ...session, expiresAt: Date.now() + 1000 });
    await render(<App />);
    expect(screen.getByText('Dolabım')).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(saved).toBeNull();
    expect(screen.getByLabelText('E-posta adresi')).toBeOnTheScreen();
  } finally {
    jest.useRealTimers();
  }
});

test('kayıt hatasında dolabı açmaz ve depolama hatasının ayrıntılarını gizler', async () => {
  jest.mocked(storage.setItemAsync).mockRejectedValueOnce(new Error('internal'));
  request.mockResolvedValueOnce(response()).mockResolvedValueOnce(response({
    user: { id: 'a' }, access_token: 'test', expires_in: 3600,
  }));
  await start();
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.getByText(/Oturum güvenle kaydedilemedi/)).toBeOnTheScreen();
  expect(screen.queryByText('Dolabım')).toBeNull();
});

test('silme hatasında dolabı kapatır ve çıkışın tekrar denenmesini sağlar', async () => {
  saved = JSON.stringify(session);
  jest.mocked(storage.deleteItemAsync).mockRejectedValueOnce(new Error());
  await render(<App />);
  await press('Hesap');
  await press('Çıkış yap');
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('Tekrar dene');
  expect(saved).toBeNull();
  expect(screen.getByLabelText('E-posta adresi')).toBeOnTheScreen();
});

test('çıkış dört önbelleği boşaltır ve geciken sonuç yeni oturuma ulaşmaz', async () => {
  const a = new Account(session);
  const snapshot = { version: '1', garments: [] };
  await a.load('wardrobe', async () => snapshot);
  await a.load('photos', async () => new Map([[path, bytes]]));
  await a.load('favorites', async () => ['a']);
  await a.load('suggestions', async () => ['a']);
  expect(a.cache.wardrobe).toEqual(snapshot);
  const show = jest.fn();
  const late = a.load('wardrobe', async () => snapshot, show);
  a.close();
  const b = new Account({ ...session, userId: 'b' });
  await b.load('wardrobe', async () => ({ version: '2', garments: [] }), show);
  await late;
  expect(show.mock.calls).toEqual([[{ version: '2', garments: [] }]]);
  expect(a.cache).toEqual({});
  expect(b.cache).toEqual({ wardrobe: { version: '2', garments: [] } });
});

test('geçersiz adresi göndermeden düzeltme ister', async () => {
  await render(<App />);
  await enter('E-posta adresi', 'test@');
  await press('Kod gönder');
  expect(screen.getByText(/Geçerli bir e-posta/)).toBeOnTheScreen();
  expect(request).not.toHaveBeenCalled();
});

test('yanlış veya süresi dolmuş koddan sonra yeni kodla dolabı açar', async () => {
  request.mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ error_code: 'otp_expired' }, 403))
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ user: { id: 'abc' }, access_token: 'test', expires_in: 3600 }));
  await start();
  expect(request).toHaveBeenCalledWith('https://example.com/auth/v1/otp',
    expect.objectContaining({ body: JSON.stringify({ email, create_user: true }) }));
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.getByText(/geçersiz veya süresi dolmuş/)).toBeOnTheScreen();
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('Yeni kod iste');
  expect(screen.getByLabelText('Doğrulama kodu')).toHaveDisplayValue('');
  await enter('Doğrulama kodu', '012345');
  await press('Doğrula');
  expect(request).toHaveBeenNthCalledWith(4, 'https://example.com/auth/v1/verify',
    expect.objectContaining({ body: JSON.stringify({ email, type: 'email', token: '012345' }) }));
  expect(screen.getByText('Dolabım')).toBeOnTheScreen();
});

test('istek sürerken ikinci gönderimi engeller', async () => {
  let finish!: () => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response()); }));
  await start();
  const button = screen.getByRole('button');
  expect(button).toBeDisabled();
  await fireEvent.press(button);
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(screen.getByLabelText('Doğrulama kodu')).toBeOnTheScreen();
});

test('oturum içermeyen yanıt dolabı açmaz, adres değiştirilebilir', async () => {
  request.mockResolvedValue(response());
  await start();
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('E-postayı değiştir');
  expect(screen.getByLabelText('E-posta adresi')).toHaveDisplayValue(email);
});
