import { fireEvent, render, screen } from '@testing-library/react-native';

import { Account } from '../../../session';
import { MultiPhotoScreen } from '../MultiPhotoScreen';
import { pickPhoto } from '../photoPicker';
import { preparePhoto } from '../preparePhoto';

jest.mock('../photoPicker', () => ({ pickPhoto: jest.fn() }));
jest.mock('../preparePhoto', () => ({ preparePhoto: jest.fn(), maxBytes: 5242880 }));
jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));

const uri = 'data:image/jpeg;base64,/9j/2Q==';
const regions = [0, 0.5].map(x => ({ x, y: 0, width: 0.5, height: 1 }));
const press = async (name: string) => fireEvent.press(screen.getByText(name));
const single = jest.fn();
const send = jest.fn();
const original = globalThis.fetch;

beforeEach(async () => {
  jest.resetAllMocks();
  globalThis.fetch = send;
  jest.mocked(pickPhoto).mockImplementation(async (_, __, show) => show(uri));
  jest.mocked(preparePhoto).mockResolvedValue(new Uint8Array([255, 216, 255, 217]));
  const account = new Account({ userId: 'a', accessToken: 'test', expiresAt: Date.now() + 300000 });
  await render(<MultiPhotoScreen account={account} onSingle={single} onClose={jest.fn()} />);
  await press('Galeriden seç');
});

afterEach(() => { globalThis.fetch = original; });

test('boş tespitte aynı fotoğrafı tek parça girişine aktarır', async () => {
  send.mockResolvedValueOnce({ ok: true, json: async () => [] });
  await press('Parçaları bul');
  expect(send.mock.calls[0][1].headers).toMatchObject({ 'X-Item-Detection': 'local' });
  await press('Tek parça olarak devam et');
  expect(single).toHaveBeenCalledWith(uri);
  expect(send).toHaveBeenCalledTimes(1);
});

test('alan değişikliği eski taslağı kapatır, atlanan yeni taslak kaydedilmez', async () => {
  send.mockResolvedValueOnce({ ok: true, json: async () => regions });
  send.mockResolvedValue({ status: 404 });
  await press('Parçaları bul');
  await press('Kırpımları hazırla');
  await press('Alanı düzenle');
  await press('Sağ');
  await press('Kırpımları hazırla');
  expect(preparePhoto).toHaveBeenLastCalledWith(uri, { ...regions[0], x: 0.02 });
  await press('Atla');
  await press('Atla');
  const requests = send.mock.calls.slice(1).map(([url]) => url);
  expect(new Set(requests).size).toBe(3);
  expect(requests.every(url => url.includes('action=discard&'))).toBe(true);
  expect(screen.getByText('Bitir')).toBeOnTheScreen();
});

test('temizleme hatasında kırpımı korur ve yalnızca seçilen parçayı tekrar işler', async () => {
  send.mockResolvedValueOnce({ ok: true, json: async () => [{ x: 0.02, y: 0.02, width: 0.96, height: 0.96 }] });
  await press('Parçaları bul');
  await press('Kırpımları hazırla');
  expect(preparePhoto).toHaveBeenCalledWith(uri, { x: 0, y: 0, width: 1, height: 1 });
  send.mockResolvedValueOnce({ ok: false });
  await press('Arka planı temizle');
  expect(screen.getByRole('alert')).toBeOnTheScreen();
  expect(send.mock.calls[1][1].headers).toMatchObject({ 'X-Photo-Cleanup': 'white-background' });
  send.mockResolvedValueOnce({ ok: true, headers: { get: () => 'image/jpeg' },
    arrayBuffer: async () => new Uint8Array([255, 216, 255, 217]).buffer });
  send.mockResolvedValueOnce({ status: 404 });
  await press('Arka planı temizle');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(send.mock.calls[3][0]).toContain('action=discard');
});

test('yükleme kesilince aynı UUID ve aynı JPEG ile tekrar gönderir', async () => {
  send.mockResolvedValueOnce({ ok: true, json: async () => [regions[0]] });
  await press('Parçaları bul');
  await press('Kırpımları hazırla');
  await fireEvent.changeText(screen.getByLabelText('Parça adı'), 'Kazak');
  send.mockRejectedValueOnce(new Error('offline'));
  await press('Dolaba kaydet');
  const [url, request] = send.mock.calls[1];
  const draftId = url.split('draftId=')[1];
  send.mockResolvedValueOnce({ ok: true, json: async () => ({ draftId, status: 'uploaded' }) });
  send.mockResolvedValueOnce({ ok: true, json: async () => ({ draftId, status: 'confirmed', garment: { id: '1' } }) });
  await press('Tekrar dene');
  expect(send.mock.calls[2][0]).toBe(url);
  expect(send.mock.calls[2][1].body).toEqual(request.body);
  expect(JSON.parse(send.mock.calls[3][1].body).name).toBe('Kazak');
  expect(screen.getByRole('button', { name: '1 · Kayıtlı' })).toBeDisabled();
});

test('partialRetry', async () => {
  const savedIds: string[] = [];
  const secondAttemptIds: string[] = [];
  const uploads: string[] = [];
  send.mockResolvedValueOnce({ ok: true, json: async () => regions });
  send.mockImplementation(async (url: string) => {
    const draftId = url.split('draftId=')[1];
    if (url.includes('action=crop&')) {
      uploads.push(draftId);
      return { ok: true, json: async () => ({ draftId, status: 'uploaded' }) };
    }
    if (savedIds.length === 1) {
      secondAttemptIds.push(draftId);
      if (secondAttemptIds.length === 1) throw new Error('offline');
    }
    savedIds.push(draftId);
    return { ok: true, json: async () => ({ draftId, status: 'confirmed', garment: { id: draftId } }) };
  });
  await press('Parçaları bul');
  await press('Kırpımları hazırla');
  for (const name of ['Kazak', 'Etek']) {
    await fireEvent.changeText(screen.getByLabelText('Parça adı'), name);
    await press('Dolaba kaydet');
  }
  await press('Tekrar dene');
  const [firstId, secondId] = uploads;
  expect(firstId).toBeTruthy();
  expect(secondId).toBeTruthy();
  expect(firstId).not.toEqual(secondId);
  expect(savedIds).toEqual([firstId, secondId]);
  expect(secondAttemptIds).toEqual([secondId, secondId]);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/gemini|catalog/i);
  expect(screen.queryByText('Dolaba kaydet')).toBeNull();
});
