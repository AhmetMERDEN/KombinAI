import { act, fireEvent, render, screen } from '@testing-library/react-native';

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
  expect(account.cache.photos).toEqual([bytes]);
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
  await press('Çıkış yap');
  expect(screen.getByLabelText('E-posta adresi')).toHaveDisplayValue('');
  expect(saved).toBeNull();
  await screen.unmount();
  await render(<App />);
  expect(screen.queryByText('Dolabım')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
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
  await press('Çıkış yap');
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('Tekrar dene');
  expect(saved).toBeNull();
  expect(screen.getByLabelText('E-posta adresi')).toBeOnTheScreen();
});

test('çıkış dört önbelleği boşaltır ve geciken sonuç yeni oturuma ulaşmaz', async () => {
  const a = new Account(session);
  for (const name of ['items', 'photos', 'favorites', 'suggestions'] as const) {
    await a.load(name, async () => ['a']);
  }
  expect(a.cache.items).toEqual(['a']);
  const show = jest.fn();
  const late = a.load('items', async () => ['late'], show);
  a.close();
  const b = new Account({ ...session, userId: 'b' });
  await b.load('items', async () => ['b'], show);
  await late;
  expect(show.mock.calls).toEqual([[['b']]]);
  expect(a.cache).toEqual({});
  expect(b.cache).toEqual({ items: ['b'] });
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
  expect(request).toHaveBeenLastCalledWith('https://example.com/auth/v1/verify',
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
