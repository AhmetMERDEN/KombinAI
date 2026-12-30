import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PermissionStatus } from 'expo';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

import type { GarmentLabels } from '../../../../backend/supabase/functions/_shared/domain';
import { Account } from '../../../session';
import { sendDraft } from '../photoDraft';
import { clearInterruptedPhotos } from '../photoPicker';
import { preparePhoto } from '../preparePhoto';
import { WardrobeScreen } from '../WardrobeScreen';
import { getWardrobe, updateGarment } from '../wardrobeRepository';

// Exercise the system picker path without the native studio module.
jest.mock('expo-camera', () => { throw new Error('ExpoCamera unavailable'); });

jest.mock('expo-image-picker', () => ({
  getPendingResultAsync: jest.fn(),
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
const mockDelete = jest.fn();
const mockList = jest.fn();
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  Directory: class {
    exists = true;
    name: string;
    constructor(root: unknown, name: string) { this.name = name; }
    list() { return mockList(this.name); }
  },
  File: class {
    uri: string;
    constructor(uri: string) { this.uri = uri; }
    get name() { return this.uri.split('/').pop(); }
    delete() { mockDelete(this.uri); }
  },
}));
jest.mock('../wardrobeRepository', () => ({ getWardrobe: jest.fn(), updateGarment: jest.fn() }));
jest.mock('../../rpc', () => ({ rpc: async () => null }));
jest.mock('../../favorites/favoriteRepository', () => ({ listFavorites: async () => [] }));
jest.mock('../preparePhoto', () => ({ preparePhoto: jest.fn(), maxBytes: 5 * 1024 * 1024 }));

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));

test('analiz için model süresine ek olarak 25 saniye bekler', async () => {
  jest.useFakeTimers();
  try {
    const session = { userId: 'a', accessToken: 'test', expiresAt: Date.now() + 300_000 };
    jest.mocked(globalThis.fetch).mockImplementationOnce(async (_, init) => {
      jest.advanceTimersByTime(120_000);
      expect(init?.signal?.aborted).toBe(false);
      jest.advanceTimersByTime(25_000);
      expect(init?.signal?.aborted).toBe(true);
      throw new Error('timeout');
    });
    await expect(sendDraft(session, 'draft', 'analyze')).rejects.toThrow('timeout');
  } finally {
    jest.useRealTimers();
  }
});

test('kesintide aynı taslağı tekrar gönderir, vazgeçince bırakır', async () => {
  gallery.mockResolvedValueOnce(photo(first));
  await open();
  await press('Galeriden seç');
  const send = jest.mocked(globalThis.fetch);
  send.mockRejectedValueOnce(new Error());
  await press('Analiz et');
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  const endpoint = String(send.mock.calls[0][0]);
  const draftId = endpoint.split('draftId=')[1];
  expect(draftId).toBeTruthy();
  const labels = { name: 'Mavi gömlek', category: 'top', color: 'blue', subtype: 'shirt' };
  send.mockResolvedValueOnce({ ok: true, json: async () => ({ draftId, status: 'ready', labels, preview: '/9j/2Q==' }) } as Response);
  await press('Tekrar dene');
  expect(send.mock.calls[1][0]).toBe(endpoint);
  expect(send.mock.calls[1][1]?.headers).toMatchObject({ 'X-Photo-Analysis': 'gemini' });
  expect(screen.getByText('Mavi gömlek')).toBeOnTheScreen();
  expect(screen.getByText(/Üst.*Mavi.*Gömlek/)).toBeOnTheScreen();
  send.mockResolvedValueOnce({ ok: true, json: async () => ({ draftId, status: 'discarded' }) } as Response);
  await press('Vazgeç');
  expect(send.mock.calls[2][0]).toBe(endpoint.replace('analyze', 'discard'));
});

test.each([
  ['cleanup_failed', /arka plan/i], ['invalid_category', /kategori/i], ['needs_retake', /tek bir/i],
  ['retryable', /analiz.*tekrar/i], ['rate_limited', /20 analiz/i],
])('%s durumunda aynı taslağı orijinal fotoğrafla yeniden analiz eder', async (status, message) => {
  gallery.mockResolvedValueOnce(photo(first)).mockResolvedValueOnce(photo(second));
  await open();
  await press('Galeriden seç');
  const send = jest.mocked(globalThis.fetch);
  send.mockImplementation(async url => ({
    ok: true, json: async () => ({
      draftId: String(url).split('draftId=')[1], status: send.mock.calls.length === 1 ? status : 'ready',
      preview: '/9j/2Q==', labels: { name: 'Kazak', category: 'top', color: 'unknown', subtype: null },
    }),
  } as Response));
  await press('Analiz et');
  expect(screen.getByRole('alert')).toHaveTextContent(message);
  expect(screen.queryByRole('button', { name: 'Dolaba kaydet' })).toBeNull();
  expect(screen.queryByText('Kazak')).toBeNull();
  await press('Tekrar dene');
  expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
  expect(send.mock.calls[1][1]?.body).toEqual(Uint8Array.of(1).buffer);
  expect(screen.getByText('Kazak')).toBeOnTheScreen();
  expect(screen.getByText(/Üst.*Bilinmiyor.*Bilinmiyor/)).toBeOnTheScreen();
  await press('Galeriden seç');
  expect(screen.queryByText('Kazak')).toBeNull();
});

const sweater = { name: 'Kazak', category: 'top', color: 'unknown', subtype: null } as const;

async function analyzeSweater(source = 'Galeriden seç', labels: GarmentLabels = sweater) {
  const picker = source === 'Fotoğraf çek' ? camera : gallery;
  picker.mockResolvedValueOnce(photo(first));
  const account = await open();
  await press(source);
  const send = jest.mocked(globalThis.fetch);
  send.mockImplementationOnce(async url => ({
    ok: true, json: async () => ({
      draftId: String(url).split('draftId=')[1], status: 'ready', labels, preview: '/9j/2Q==',
    }),
  } as Response));
  await press('Analiz et');
  await fireEvent(screen.getByLabelText(preview), 'load');
  const endpoint = String(send.mock.calls[0][0]).replace('action=analyze', 'action=confirm');
  return { account, send, endpoint, draftId: endpoint.split('draftId=')[1] };
}

test.each(['Galeriden seç', 'Fotoğraf çek'])('%s ile çift dokunuşta bir kez onaylar, bilinmeyen renk ve türle dolabı yeniler', async source => {
  const { account, send, endpoint, draftId } = await analyzeSweater(source);
  const garment = { ...sweater, id: '2', photoPath: 'sweater.jpg', updatedAt: '2026-12-22T10:00:00Z' };
  jest.mocked(getWardrobe).mockResolvedValueOnce({ version: '2', garments: [garment] });
  jest.mocked(account.loadPhoto).mockImplementation(async (_, show) => show(Uint8Array.of(1)));
  let finish!: () => void;
  send.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ok: true, json: async () => ({ status: 'confirmed', draftId, garment }) } as Response);
  }));
  const button = screen.getByRole('button', { name: 'Dolaba kaydet' });
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toBe(endpoint);
  expect(send.mock.calls[1][1]?.body).toBeUndefined();
  expect(screen.getByRole('button', { name: 'Vazgeç' })).toBeDisabled();
  await act(async () => finish());
  expect(screen.getByLabelText('Kazak fotoğrafı')).toHaveProp('source', { uri: firstPreview });
  expect(account.cache.wardrobe).toEqual({ version: '2', garments: [garment] });
  expect(send).toHaveBeenCalledTimes(2);
});

test('kameradan gelen özgün renk ve türü önizleme ve düzeltmede gösterir', async () => {
  await analyzeSweater('Fotoğraf çek', {
    name: 'Kum Beji Eşofman Altı', category: 'bottom', color: 'Kum Beji', subtype: 'Eşofman Altı',
  });
  expect(screen.getByText('Alt · Kum Beji · Eşofman Altı')).toBeTruthy();
  await press('Düzelt');
  expect(screen.getByLabelText('Renk, Kum Beji')).toBeTruthy();
  expect(screen.getByLabelText('Tür, Eşofman Altı')).toBeTruthy();
});

test('süresi geçen taslak yerine yeni kimlikle yeniden analiz başlatır', async () => {
  const { send, draftId } = await analyzeSweater();
  send.mockResolvedValueOnce({ ok: false, status: 404 } as Response);
  await press('Dolaba kaydet');
  expect(screen.getByRole('alert')).toHaveTextContent(/yeniden analiz/i);
  expect(screen.queryByRole('button', { name: 'Dolaba kaydet' })).toBeNull();
  send.mockRejectedValueOnce(new Error());
  await press('Analiz et');
  expect(String(send.mock.calls[2][0])).not.toContain(draftId);
  expect(send.mock.calls[2][1]?.body).toBeDefined();
});

test('desen ve mevsim düzeltmelerini yalnız onayda gönderir, ayakkabıya kalıp taşımaz', async () => {
  const { send, draftId } = await analyzeSweater('Galeriden seç', {
    ...sweater, features: { pattern: 'solid', fit: 'loose', seasons: ['winter'] },
  });
  expect(screen.getByText(/Desen: Düz/)).toBeOnTheScreen();
  await press('Düzelt');
  await press('Desen, Düz');
  await press('Çizgili');
  await press('Mevsim, Kış');
  await press('Kış');
  await press('İlkbahar');
  await press('Yaz');
  await press('Kategori, Üst');
  await press('Ayakkabı');
  expect(screen.queryByText('Kalıp')).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
  send.mockImplementationOnce(async (_, init) => {
    const garment = { ...JSON.parse(String(init?.body)), id: '2', photoPath: 'shoe.jpg', updatedAt: '2026-12-22T10:00:00Z' };
    jest.mocked(getWardrobe).mockResolvedValueOnce({ version: '2', garments: [garment] });
    return { ok: true, json: async () => ({ status: 'confirmed', draftId, garment }) } as Response;
  });
  await press('Dolaba kaydet');
  expect(JSON.parse(String(send.mock.calls[1][1]?.body)).features).toEqual({
    pattern: 'striped', seasons: ['spring', 'summer'],
  });
  await press('Kazak');
  expect(screen.getByLabelText('Desen, Çizgili')).toBeOnTheScreen();
  await press('Mevsim, İlkbahar, Yaz');
  await press('Temizle');
  expect(screen.getByLabelText('Mevsim, Belirtilmedi')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  expect(send).toHaveBeenCalledTimes(2);
});

test('son öneriyi temizleyince onayda boş özellik nesnesi gönderir', async () => {
  const { send } = await analyzeSweater('Galeriden seç', { ...sweater, features: { texture: 'smooth' } });
  await press('Düzelt');
  await press('Doku, Pürüzsüz');
  await press('Temizle');
  send.mockRejectedValueOnce(new Error());
  await press('Dolaba kaydet');
  expect(JSON.parse(String(send.mock.calls[1][1]?.body)).features).toEqual({});
});

test('eski parçayı analizsiz düzenler, iptali atar ve yalnız özellik değişikliğini kaydeder', async () => {
  await open();
  await press('Vazgeç');
  await press('Gömlek');
  await press('Tarz, Belirtilmedi');
  await press('Klasik');
  await press('Vazgeç');
  expect(updateGarment).not.toHaveBeenCalled();
  await press('Gömlek');
  expect(screen.getByLabelText('Tarz, Belirtilmedi')).toBeOnTheScreen();
  await press('Kumaş görünümü, Belirtilmedi');
  await press('Denim');
  await press('Kaydet');
  expect(updateGarment).toHaveBeenCalledWith(expect.anything(), expect.anything(),
    expect.objectContaining({ features: { fabricLook: 'denim' } }));
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('düzeltmeleri korur, yanıt kaybolunca aynı taslağı fotoğrafsız yeniden onaylar', async () => {
  const { send, endpoint } = await analyzeSweater('Galeriden seç', {
    ...sweater, features: { fit: 'loose', pattern: 'solid' },
  });
  await press('Düzelt');
  await fireEvent.changeText(screen.getByLabelText('Parça adı'), ' ');
  expect(screen.getByRole('button', { name: 'Dolaba kaydet' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Parça adı'), ' Mavi ceket ');
  await press('Kategori, Üst');
  await press('Dış giyim');
  await press('Tür, Bilinmiyor');
  await press('Ceket');
  await press('Renk, Bilinmiyor');
  await press('Mavi');
  send.mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error());
  await press('Dolaba kaydet');
  expect(screen.getByText(/kaydedilemedi/i)).toHaveProp('accessibilityRole', 'alert');
  await press('Dolaba kaydet');
  for (const [url, init] of send.mock.calls.slice(1)) {
    expect(url).toBe(endpoint);
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Mavi ceket', category: 'outerwear', color: 'blue', subtype: 'jacket',
      features: { pattern: 'solid' },
    });
  }
  expect(send).toHaveBeenCalledTimes(3);
});

const camera = jest.mocked(picker.launchCameraAsync);
const gallery = jest.mocked(picker.launchImageLibraryAsync);
const permission = jest.mocked(picker.getCameraPermissionsAsync);
const requestPermission = jest.mocked(picker.requestCameraPermissionsAsync);
const granted = { granted: true, canAskAgain: true, expires: 'never', status: PermissionStatus.GRANTED } as const;
const denied = { ...granted, granted: false, status: PermissionStatus.DENIED };
const canceled = { canceled: true, assets: null } as const;
const photo = (uri: string): picker.ImagePickerResult => ({
  canceled: false, assets: [{ uri, type: 'image', width: 800, height: 600 }],
});
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const preview = 'Seçilen fotoğraf';
const first = 'file:///cache/ImagePicker/11111111-1111-4111-8111-111111111111.jpg';
const second = 'file:///cache/ImagePicker/22222222-2222-4222-8222-222222222222.jpg';
const firstPreview = 'data:image/jpeg;base64,AQ==';
const secondPreview = 'data:image/jpeg;base64,Ag==';
const originalFetch = globalThis.fetch;

test.each(['android', 'ios'] as const)('%s tek analizle temizlenmiş fotoğrafı ve özellikleri onaya getirir', async os => {
  jest.replaceProperty(Platform, 'OS', os);
  gallery.mockResolvedValueOnce(photo('content://media/photo/1'));
  await open();
  await press('Galeriden seç');
  expect(screen.queryByText('Arka planı temizle')).toBeNull();
  expect(screen.getByText(/Analiz et ile arka planı/i)).toBeOnTheScreen();
  const send = jest.mocked(globalThis.fetch);
  send.mockImplementationOnce(async url => ({
    ok: true, json: async () => ({
      draftId: String(url).split('draftId=')[1], status: 'ready', labels: sweater, preview: '/9j/2Q==',
    }),
  } as Response));
  await press('Analiz et');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][1]?.headers).toMatchObject({ 'X-Photo-Cleanup': 'catalog' });
  expect(screen.getByText(/rengi, kesimi ve desenleri/)).toBeOnTheScreen();
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: 'data:image/jpeg;base64,/9j/2Q==' });
  expect(screen.getByText('Kazak')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Dolaba kaydet' })).toBeDisabled();
  await fireEvent(screen.getByLabelText(preview), 'load');
  expect(screen.getByRole('button', { name: 'Dolaba kaydet' })).toBeEnabled();
  await press('Vazgeç');
  expect(mockDelete).not.toHaveBeenCalled();
});

test.each(['Galeriden seç', 'Fotoğraf çek'])('%s ile temizlenmemiş fotoğrafı kaydetmez', async source => {
  const picker = source === 'Fotoğraf çek' ? camera : gallery;
  picker.mockResolvedValueOnce(photo(first));
  await open();
  await press(source);
  const send = jest.mocked(globalThis.fetch);
  send.mockImplementationOnce(async url => ({
    ok: true, json: async () => ({
      draftId: String(url).split('draftId=')[1], status: 'ready', labels: sweater,
    }),
  } as Response));
  await press('Analiz et');
  expect(screen.getByRole('alert')).toHaveTextContent(/arka plan/i);
  expect(screen.queryByText('Dolaba kaydet')).toBeNull();
  expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeEnabled();
  expect(send).toHaveBeenCalledTimes(1);
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  jest.mocked(preparePhoto).mockImplementation(async uri => Uint8Array.of(uri === second ? 2 : 1));
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(picker.getPendingResultAsync).mockResolvedValue(null);
  globalThis.fetch = jest.fn();
  const values = new Map<string, string>();
  jest.mocked(storage.getItemAsync).mockImplementation(async key => values.get(key) ?? null);
  jest.mocked(storage.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
  jest.mocked(storage.deleteItemAsync).mockImplementation(async key => { values.delete(key); });
  permission.mockResolvedValue(granted);
  jest.mocked(getWardrobe).mockResolvedValue({ version: '1', garments: [{
    id: '1', name: 'Gömlek', category: 'top', color: 'white', subtype: 'shirt',
    photoPath: 'shirt.jpg', updatedAt: '2026-12-21T10:00:00Z',
  }] });
});

afterEach(() => {
  jest.restoreAllMocks();
  globalThis.fetch = originalFetch;
});

test('açılışta yalnızca yarım kalan Expo kopyalarını temizler', async () => {
  const { File } = jest.requireMock('expo-file-system');
  mockList.mockImplementation((folder: string) => [
    new File(first.replace('ImagePicker', folder)), new File('other.jpg'),
  ]);
  await clearInterruptedPhotos();
  const capture = first.replace('ImagePicker', 'Camera');
  expect(mockDelete.mock.calls.flat()).toEqual([first.replace('ImagePicker', 'ImageManipulator'), first, capture]);
  mockDelete.mockClear();
  await storage.setItemAsync('kombinai.pendingPhoto.v1', 'pending');
  await clearInterruptedPhotos();
  expect(mockDelete.mock.calls.flat()).toEqual([first.replace('ImagePicker', 'ImageManipulator'), capture]);
});

async function open(userId = 'a') {
  const account = new Account({ userId, accessToken: 'test', expiresAt: Date.now() + 60000 });
  jest.spyOn(account, 'loadPhoto').mockResolvedValue();
  await render(<WardrobeScreen account={account} onLogout={jest.fn()} />);
  await press('Parça ekle');
  return account;
}

test('ilk kullanım açıklamasını yalnızca ilgili hesap kapatır', async () => {
  await storage.setItemAsync('kombinai.photoNotice.v3.a', 'seen');
  jest.mocked(getWardrobe).mockResolvedValue({ version: '0', garments: [] });
  await open();
  expect(screen.getByText(/Google Gemini/)).toBeOnTheScreen();
  expect(screen.getByText(/yapay zekâ/i)).toHaveTextContent(/KombinAI’da 24 saat.*Google.*saklayabilir/);
  await press('Anladım');
  await press('Vazgeç');
  await press('Parça ekle');
  expect(screen.queryByText(/yapay zekâ/i)).toBeNull();
  await screen.unmount();
  await open('b');
  expect(screen.getByText(/yapay zekâ/i)).toBeOnTheScreen();
});

test('galeriden tek fotoğrafı yerel gösterir, vazgeçince seçimi siler ve dolabı korur', async () => {
  gallery.mockResolvedValueOnce(photo(first));
  await open();
  await press('Galeriden seç');
  expect(gallery).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images'], allowsMultipleSelection: false }));
  expect(permission).not.toHaveBeenCalled();
  expect(requestPermission).not.toHaveBeenCalled();
  expect(preparePhoto).toHaveBeenCalledWith(first);
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: firstPreview });
  expect(mockDelete).toHaveBeenCalledWith(first);
  await press('Vazgeç');
  expect(mockDelete).toHaveBeenCalledWith(first);
  expect(screen.getByText('Gömlek')).toBeOnTheScreen();
  await press('Parça ekle');
  expect(screen.queryByLabelText(preview)).toBeNull();
  expect(getWardrobe).toHaveBeenCalledTimes(1);
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('ilk seçimi iptal edince önizleme açmaz', async () => {
  gallery.mockResolvedValueOnce(canceled);
  await open();
  await press('Galeriden seç');
  expect(screen.queryByLabelText(preview)).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  await press('Vazgeç');
  expect(screen.getByText('Gömlek')).toBeOnTheScreen();
});

test('izin alır, yeniden çekimi iptal edince ilk fotoğrafı korur, yeni çekimde değiştirir', async () => {
  permission.mockResolvedValueOnce(denied);
  requestPermission.mockResolvedValueOnce(granted);
  camera.mockResolvedValueOnce(photo(first)).mockResolvedValueOnce(canceled).mockResolvedValueOnce(photo(second));
  await open();
  await press('Fotoğraf çek');
  expect(camera).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images'] }));
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: firstPreview });
  await press('Yeniden çek');
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: firstPreview });
  expect(preparePhoto).toHaveBeenCalledTimes(1);
  await press('Yeniden çek');
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: secondPreview });
  expect(mockDelete).toHaveBeenCalledWith(first);
  expect(requestPermission).toHaveBeenCalledTimes(1);
});

test.each([true, false])('izin reddinde dolap değişmez, galeri açık kalır (canAskAgain=%s)', async canAskAgain => {
  permission.mockResolvedValueOnce({ ...denied, canAskAgain });
  requestPermission.mockResolvedValueOnce(denied);
  gallery.mockResolvedValueOnce(photo(first));
  await open();
  await press('Fotoğraf çek');
  expect(camera).not.toHaveBeenCalled();
  expect(requestPermission).toHaveBeenCalledTimes(canAskAgain ? 1 : 0);
  expect(screen.getByRole('alert')).toHaveTextContent(canAskAgain ? /kamera izni/ : /ayarlar/i);
  await press('Galeriden seç');
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: firstPreview });
  await press('Vazgeç');
  expect(screen.getByText('Gömlek')).toBeOnTheScreen();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('uzak adresi açmaz ve seçici hatasından sonra tekrar seçime izin verir', async () => {
  gallery.mockResolvedValueOnce(photo('https://example.com/image.jpg'))
    .mockRejectedValueOnce(new Error('private')).mockResolvedValueOnce(photo(second));
  await open();
  await press('Galeriden seç');
  expect(screen.queryByLabelText(preview)).toBeNull();
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  expect(preparePhoto).not.toHaveBeenCalled();
  await press('Galeriden seç');
  expect(screen.getByRole('alert')).not.toHaveTextContent('private');
  await press('Galeriden seç');
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: secondPreview });
});

test('işlenemeyen fotoğrafı temizler ve yeniden seçime izin verir', async () => {
  gallery.mockResolvedValueOnce(photo(first)).mockResolvedValueOnce(photo(second));
  jest.mocked(preparePhoto).mockRejectedValueOnce(new Error('private'));
  await open();
  await press('Galeriden seç');
  expect(screen.queryByLabelText(preview)).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent(/başka bir fotoğraf seç/);
  expect(mockDelete).toHaveBeenCalledWith(first);
  await press('Galeriden seç');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: secondPreview });
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('video girişini dönüştürmeden reddeder ve seçici kopyasını siler', async () => {
  gallery.mockResolvedValueOnce({
    canceled: false, assets: [{ type: 'video', uri: first, width: 640, height: 480 }],
  });
  await open();
  await press('Galeriden seç');
  expect(preparePhoto).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledWith(first);
  expect(screen.getByRole('alert')).toHaveTextContent(/başka bir fotoğraf seç/);
});

test('eski Android sürümlerinde çekim sırasında reddedilen ek izin için galeri önerir', async () => {
  camera.mockRejectedValueOnce(Object.assign(new Error(), { code: 'ERR_USER_REJECTED_PERMISSIONS' }));
  await open();
  await press('Fotoğraf çek');
  expect(screen.getByRole('alert')).toHaveTextContent(/ayarlarından.*galeriden/);
  expect(screen.queryByLabelText(preview)).toBeNull();
});

test('oturum kapanınca geciken fotoğrafı göstermez', async () => {
  let finish!: () => void;
  gallery.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(photo(first)); }));
  const account = await open();
  await press('Galeriden seç');
  expect(screen.getByRole('button', { name: 'Fotoğraf çek' })).toBeDisabled();
  account.close();
  await act(async () => finish());
  expect(screen.queryByLabelText(preview)).toBeNull();
  expect(mockDelete).toHaveBeenCalledWith(first);
});

test.each(['content://media/photo/1', 'file:///cache/other.jpg', 'file:///cache/ImagePicker/../other.jpg'])(
  'seçici önbelleği dışındaki fotoğrafı silmez (%s)', async uri => {
    gallery.mockResolvedValueOnce(photo(uri));
    await open();
    await press('Galeriden seç');
    await press('Vazgeç');
    expect(mockDelete).not.toHaveBeenCalled();
  },
);

test.each(['hata', 'ret', 'başka hesap'])('Android seçici hatasını yalnızca ilgili oturumda gösterir (%s)', async mode => {
  const expiresAt = Date.now() + 60000;
  const account = new Account({ userId: 'a', accessToken: 'test', expiresAt });
  jest.spyOn(account, 'loadPhoto').mockResolvedValue();
  const key = 'kombinai.pendingPhoto.v1';
  await storage.setItemAsync(key, (mode === 'başka hesap' ? 'b.' : 'a.') + expiresAt);
  const pending = jest.mocked(picker.getPendingResultAsync);
  if (mode === 'hata') pending.mockResolvedValueOnce({ code: 'ERR_READ', message: 'private' });
  else pending.mockRejectedValueOnce(new Error('private'));
  await render(<WardrobeScreen account={account} onLogout={jest.fn()} />);
  expect(await storage.getItemAsync(key)).toBeNull();
  if (mode === 'başka hesap') expect(screen.queryByRole('alert')).toBeNull();
  else expect(screen.getByRole('alert')).toHaveTextContent(/başka bir fotoğraf seç/);
});

test.each(['aynı oturum', 'başka hesap', 'yeni oturum', 'bozuk dosya'])('Android bekleyen seçimi oturumla eşleştirir (%s)', async mode => {
  gallery.mockReturnValueOnce(new Promise(() => {}));
  const account = await open();
  await press('Galeriden seç');
  await screen.unmount();
  jest.mocked(picker.getPendingResultAsync).mockResolvedValueOnce(photo(first));
  const session = { ...account.session };
  if (mode === 'başka hesap') session.userId = 'b';
  if (mode === 'yeni oturum') session.expiresAt += 10000;
  if (mode === 'bozuk dosya') jest.mocked(preparePhoto).mockRejectedValueOnce(new Error());
  const restored = new Account(session);
  jest.spyOn(restored, 'loadPhoto').mockResolvedValue();
  await render(<WardrobeScreen account={restored} onLogout={jest.fn()} />);
  if (mode === 'aynı oturum') {
    expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: firstPreview });
    await screen.unmount();
  } else if (mode === 'bozuk dosya') {
    expect(screen.getByRole('alert')).toHaveTextContent(/başka bir fotoğraf seç/);
    gallery.mockResolvedValueOnce(photo(second));
    await press('Galeriden seç');
    expect(screen.getByLabelText(preview)).toHaveProp('source', { uri: secondPreview });
  } else {
    expect(screen.queryByLabelText(preview)).toBeNull();
    expect(preparePhoto).not.toHaveBeenCalled();
  }
  expect(mockDelete).toHaveBeenCalledWith(first);
});
