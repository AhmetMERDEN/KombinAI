import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import type { Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { Account } from '../../../session';
import { WardrobeScreen } from '../../wardrobe/WardrobeScreen';
import { getWardrobe } from '../../wardrobe/wardrobeRepository';

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));
jest.mock('../../wardrobe/wardrobeRepository', () => ({ getWardrobe: jest.fn() }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null) }));

const userId = '11111111-1111-4111-8111-111111111111';
function garment(n: number, name: string, category: Garment['category']): Garment {
  const id = `22222222-2222-4222-8222-22222222222${n}`;
  return { id, name, category, subtype: null, color: 'blue', updatedAt: 'now', photoPath: `${userId}/${id}.jpg` };
}
const shirt = garment(1, 'Gömlek', 'top');
const jeans = garment(2, 'Kot', 'bottom');
const jacket = garment(3, 'Ceket', 'outerwear');
const coat = garment(4, 'Kaban', 'outerwear');
const dress = garment(5, 'Elbise', 'one_piece');
const reason = 'Yakın tonlar yumuşak bir geçiş sağlıyor.';
const single = { status: 'ready', results: [{ code: 'C1', reason }] };
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const original = globalThis.fetch;
const rank = jest.fn();

function response(data: unknown, status = 200) {
  return { status, ok: status === 200, json: async () => data };
}

async function open(...garments: Garment[]) {
  const account = new Account({ userId, accessToken: 'session', expiresAt: Date.now() + 60000 });
  jest.mocked(getWardrobe).mockResolvedValueOnce({ garments, version: '9007199254740993' });
  rank.mockReset().mockResolvedValue(response(single));
  globalThis.fetch = jest.fn(async (url, options) => {
    if (String(url).includes('/storage/')) {
      const item = garments.find(g => String(url).endsWith(g.photoPath));
      if (!item) throw new Error();
      return { ok: true, headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => new Uint8Array([Number(item.id.slice(-1))]).buffer };
    }
    return rank(url, options);
  });
  await render(<WardrobeScreen account={account} onLogout={jest.fn()} />);
}

afterEach(() => { globalThis.fetch = original; });

test('Android geri tuşu öneriyi kapatır ve dolap filtresini korur', async () => {
  const listener = jest.spyOn(BackHandler, 'addEventListener');
  try {
    await open(shirt, jeans);
    await press('Üst');
    await press('Kombin öner');
    const back = listener.mock.calls.find(([event]) => event === 'hardwareBackPress')?.[1];
    expect(back).toBeDefined();
    await act(async () => { expect(back!({ type: 'hardwareBackPress', timeStamp: 1 })).toBe(true); });
    expect(screen.getByRole('button', { name: 'Gömlek' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Kot' })).toBeNull();
    expect(screen.queryByText(reason)).toBeNull();
  } finally {
    listener.mockRestore();
  }
});

test('filtreye rağmen tüm dolabı kullanır ve tek adayın kayıtlı fotoğraflarını gösterir', async () => {
  await open(shirt, jeans);
  await press('Üst');
  await press('Kombin öner');
  const [url, options] = rank.mock.calls[0];
  expect(url).toBe('https://example.test/functions/v1/rank-outfits');
  expect(options).toMatchObject({ method: 'POST', headers: { apikey: 'test', Authorization: 'Bearer session' } });
  expect(JSON.parse(options.body)).toEqual({
    version: '9007199254740993', candidates: [{ code: 'C1', garmentIds: [shirt.id, jeans.id] }],
  });
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,AQ==' });
  expect(screen.getByLabelText('Kot fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,Ag==' });
  expect(screen.queryByText('2. kombin')).toBeNull();
});

test('yalnızca ilk üç farklı geçerli adayı sırayla gösterir, her birinde seçilen ceket vardır', async () => {
  await open(jacket, coat, shirt, jeans, dress, garment(6, 'Etek', 'bottom'), garment(7, 'Şort', 'bottom'));
  await press('Ceket');
  rank.mockResolvedValueOnce(response({ status: 'ready', results: [
    { code: 'C0', reason: 'Dolap dışı' }, { code: 'C2', reason, garmentIds: ['foreign'] },
    { code: 'C2', reason: 'Tekrar' }, { code: 'C1', reason: ' ' },
    { code: 'C1', reason: 'Nötr tonlar sade bir bütünlük sağlıyor.' },
    { code: 'C3', reason }, { code: 'C4', reason: 'Fazla' },
  ] }));
  await press('Bu parçayla kombin öner');
  for (const [index, name] of ['Elbise', 'Kot', 'Etek'].entries()) {
    const result = within(screen.getByTestId(`outfit-${index + 1}`));
    expect(result.getByText(name)).toBeOnTheScreen();
    expect(result.getByLabelText('Ceket fotoğrafı')).toBeOnTheScreen();
    expect(result.getByText(index === 1 ? 'Nötr tonlar sade bir bütünlük sağlıyor.' : reason)).toBeOnTheScreen();
  }
  expect(screen.queryByText(/Kaban|Dolap dışı|Tekrar|Fazla|Şort/)).toBeNull();
});

test.each([
  [[shirt], /bir alt parça.*tek parça/], [[jeans], /bir üst parça.*tek parça/], [[], /üst ve alt.*tek parça/],
] as const)('eksik kategoriyi gösterir ve fotoğraf ekranını açar (%#)', async (items, message) => {
  await open(...items);
  await press('Kombin öner');
  expect(screen.getByText(message)).toBeOnTheScreen();
  expect(rank).not.toHaveBeenCalled();
  await press('Parça ekle');
  expect(screen.getByText('Fotoğraf çek')).toBeOnTheScreen();
});

test('seçili gömleği dışarıda bırakacak tek parça seçeneğini sunmaz', async () => {
  await open(shirt, dress);
  await press('Gömlek');
  await press('Bu parçayla kombin öner');
  expect(screen.getByText(/bir alt parça ekle/)).toBeOnTheScreen();
  expect(screen.queryByText(/tek parça/)).toBeNull();
  expect(rank).not.toHaveBeenCalled();
});

test('sürüm çakışmasında dolabı yeniler ve istek sırasında silinen ceketi geri getirmez', async () => {
  await open(jacket, dress);
  await press('Ceket');
  let finish!: () => void;
  rank.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(single, 409)); }));
  await press('Bu parçayla kombin öner');
  expect(screen.getByText(/hazırlanıyor/)).toBeOnTheScreen();
  jest.mocked(getWardrobe).mockResolvedValueOnce({ version: '9007199254740994', garments: [dress] });
  await act(async () => finish());
  expect(screen.getByText('Elbise')).toBeOnTheScreen();
  expect(screen.queryByText('Ceket')).toBeNull();
  expect(screen.queryByText(reason)).toBeNull();
});

test('önceki seçimden geç gelen yanıt yeni kombini değiştirmez', async () => {
  await open(jacket, coat, dress);
  let finish!: () => void;
  rank.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(single, 409)); }));
  await press('Ceket');
  await press('Bu parçayla kombin öner');
  await press('Dolaba dön');
  await press('Kaban');
  await press('Bu parçayla kombin öner');
  await act(async () => finish());
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(screen.getByLabelText('Kaban fotoğrafı')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Ceket fotoğrafı')).toBeNull();
});

test('kaydedilmemiş değişikliklerle öneri istemez, geçersiz sıralamada yeniden denemeye izin verir', async () => {
  await open(dress);
  await press('Elbise');
  await fireEvent.changeText(screen.getByLabelText('Parça adı'), 'Yeni ad');
  expect(screen.getByRole('button', { name: 'Bu parçayla kombin öner' })).toBeDisabled();
  await press('Vazgeç');
  rank.mockResolvedValueOnce(response({ status: 'ready', results: [{ code: 'C2', reason }] }));
  await press('Kombin öner');
  expect(screen.queryByText(reason)).toBeNull();
  await press('Tekrar dene');
  expect(screen.getByText(reason)).toBeOnTheScreen();
});
