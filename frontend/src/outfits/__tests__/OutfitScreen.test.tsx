import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import type { Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { Account } from '../../../session';
import { listFavorites, removeFavorite, saveFavorite } from '../../favorites/favoriteRepository';
import { WardrobeScreen } from '../../wardrobe/WardrobeScreen';
import { getWardrobe } from '../../wardrobe/wardrobeRepository';

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));
jest.mock('../../wardrobe/wardrobeRepository', () => ({ getWardrobe: jest.fn() }));
jest.mock('../../favorites/favoriteRepository', () => ({
  listFavorites: jest.fn(async () => []), saveFavorite: jest.fn(), removeFavorite: jest.fn(),
}));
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
const reason = 'Tek parça günlük bir görünüm sunuyor.';
const pairReason = 'Üst ve alt günlük kullanım için birbirini tamamlıyor.';
const single = { status: 'ready', results: [{ code: 'C1', reason }] };
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const original = globalThis.fetch;
const rank = jest.fn();
const styleRpc = jest.fn();
const weather = jest.fn();

function response(data: unknown, status = 200) {
  return { status, ok: status === 200, json: async () => data };
}

async function open(...garments: Garment[]) {
  const account = new Account({ userId, accessToken: 'session', expiresAt: Date.now() + 300_000 });
  jest.mocked(getWardrobe).mockResolvedValue({ garments, version: '9007199254740993' });
  styleRpc.mockReset().mockResolvedValue(response(null));
  weather.mockReset();
  rank.mockReset().mockResolvedValue(response(!garments.some(item => item.category === 'one_piece')
    ? { status: 'ready', results: [{ code: 'C1', reason: pairReason }] } : single));
  globalThis.fetch = jest.fn(async (url, options) => {
    if (String(url).includes('/storage/')) {
      const item = garments.find(g => String(url).endsWith(g.photoPath));
      if (!item) throw new Error();
      return { ok: true, headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => new Uint8Array([Number(item.id.slice(-1))]).buffer };
    }
    if (String(url).endsWith('/get_style') || String(url).endsWith('/set_style')) return styleRpc(url, options);
    if (String(url).endsWith('/weather')) return weather(url, options);
    return rank(url, options);
  });
  await render(<WardrobeScreen key={account.session.userId} account={account} onLogout={jest.fn()} />);
  return account;
}

afterEach(() => { globalThis.fetch = original; });

const consent = () => screen.getByRole('switch', { name: 'Favori benzerliğini göster' });
const score = (value: number) => expect(screen.getByText(`Favori benzerliği · ${value}/100`)).toBeOnTheScreen();

test('tek kombini tekrar sunar, aynı isteğin tekrarını saymaz ve izin kapanınca geçmişi siler', async () => {
  const account = await open(dress);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(account.cache.recentOutfits).toBeUndefined();
  await fireEvent(consent(), 'valueChange', true);
  expect(account.cache.recentOutfits).toEqual([]);
  await press('Dolaba dön');
  rank.mockRejectedValueOnce(new Error());
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(account.cache.recentOutfits).toEqual([dress.id]);
  await press('Tekrar dene');
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(account.cache.recentOutfits).toEqual([dress.id]);
  await press('Dolaba dön');
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(account.cache.recentOutfits).toEqual([dress.id, dress.id]);
  await fireEvent(consent(), 'valueChange', false);
  expect(account.cache.recentOutfits).toBeUndefined();
  await fireEvent(consent(), 'valueChange', true);
  expect(account.cache.recentOutfits).toEqual([]);
  await press('Dolaba dön');
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(account.cache.recentOutfits).toEqual([dress.id]);
  account.close();
  expect(account.cache.recentOutfits).toBeUndefined();
});

test('iptal edilen ve eski dolaba ait yanıtları geçmişe eklemez', async () => {
  const account = await open(dress);
  let finish!: () => void;
  rank.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(single)); }));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  await fireEvent(consent(), 'valueChange', true);
  await press('Dolaba dön');
  await act(async () => finish());
  rank.mockResolvedValueOnce(response(single, 409));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(account.cache.recentOutfits).toEqual([]);
});

test('oturum iznini korur, favori ekleme ve kaldırmayı hemen yansıtır, kapatınca kayıtları korur', async () => {
  const saved = { id: 'f', garments: [shirt, jeans] };
  jest.mocked(saveFavorite).mockResolvedValueOnce(saved);
  await open(shirt, jeans);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(consent()).toHaveProp('value', false);
  await fireEvent(consent(), 'valueChange', true);
  score(50);
  await press('Favoriye ekle');
  score(100);
  await fireEvent(consent(), 'valueChange', false);
  expect(screen.queryByText(/Favori benzerliği ·/)).toBeNull();
  expect(removeFavorite).not.toHaveBeenCalled();
  await fireEvent(consent(), 'valueChange', true);
  score(100);
  await press('Favoriden çıkar');
  score(50);
  expect(rank).toHaveBeenCalledTimes(1);
  await press('Dolaba dön');
  jest.mocked(listFavorites).mockRejectedValueOnce(new Error());
  await press('Kombin öner');
  await press('Seçmeden devam et');
  score(50);
});

test('kayıtlı favorinin eksik stilini dolaptan alır ve yalnızca izinle gösterir', async () => {
  const classic: Garment = { ...dress, color: 'unknown', features: { style: 'classic' } };
  await open(classic);
  jest.mocked(listFavorites).mockResolvedValueOnce([{ id: 'f', garments: [{ ...dress, color: 'unknown' }] }]);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.queryByText(/Favori benzerliği ·/)).toBeNull();
  await fireEvent(consent(), 'valueChange', true);
  score(100);
});

test('hesap değişince izni sıfırlar ve eski hesabın geç favorilerini yok sayar', async () => {
  const previous = await open(shirt, jeans);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  await fireEvent(consent(), 'valueChange', true);
  await press('Dolaba dön');
  let finish!: () => void;
  jest.mocked(listFavorites).mockReturnValueOnce(new Promise(resolve => {
    finish = () => resolve([{ id: 'old', garments: [shirt, jeans] }]);
  }));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(previous.cache.recentOutfits).toHaveLength(1);
  const account = new Account({ userId: 'other', accessToken: 'other', expiresAt: Date.now() + 300_000 });
  await screen.rerender(<WardrobeScreen key={account.session.userId} account={account} onLogout={jest.fn()} />);
  expect(previous.cache.recentOutfits).toBeUndefined();
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(consent()).toHaveProp('value', false);
  await fireEvent(consent(), 'valueChange', true);
  expect(account.cache.recentOutfits).toEqual([]);
  await act(async () => finish());
  score(50);
});

test('Android geri tuşu öneriyi kapatır ve dolap filtresini korur', async () => {
  const listener = jest.spyOn(BackHandler, 'addEventListener');
  try {
    await open(shirt, jeans);
    await press('Üst');
    await press('Kombin öner');
    await press('Seçmeden devam et');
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
  await press('Seçmeden devam et');
  const [url, options] = rank.mock.calls[0];
  expect(url).toBe('https://example.test/functions/v1/rank-outfits');
  expect(options).toMatchObject({ method: 'POST', headers: { apikey: 'test', Authorization: 'Bearer session' } });
  expect(JSON.parse(options.body)).toEqual({
    rankingVersion: 2, version: '9007199254740993', candidates: [{ code: 'C1', garmentIds: [shirt.id, jeans.id] }],
  });
  expect(screen.getByText(pairReason)).toBeOnTheScreen();
  expect(screen.getByLabelText('Gömlek fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,AQ==' });
  expect(screen.getByLabelText('Kot fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,Ag==' });
  expect(screen.queryByText('2. kombin')).toBeNull();
});

test('yalnızca ilk üç farklı geçerli adayı sırayla gösterir, her birinde seçilen ceket vardır', async () => {
  const account = await open(jacket, coat, shirt, jeans, dress, garment(6, 'Etek', 'bottom'), garment(7, 'Şort', 'bottom'));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  await fireEvent(consent(), 'valueChange', true);
  await press('Dolaba dön');
  await press('Ceket');
  rank.mockResolvedValueOnce(response({ status: 'ready', results: [
    { code: 'C0', reason: 'Dolap dışı' }, { code: 'C4', reason, garmentIds: ['foreign'] },
    { code: 'C4', reason: 'Tekrar' }, { code: 'C1', reason: ' ' },
    { code: 'C1', reason: 'Ayakkabı kombini tamamlıyor.' },
    { code: 'C1', reason: pairReason },
    { code: 'C2', reason: pairReason }, { code: 'C3', reason: 'Fazla' },
  ] }));
  await press('Bu parçayla kombin öner');
  await press('Seçmeden devam et');
  expect(account.cache.recentOutfits).toHaveLength(3);
  for (const [index, name] of ['Elbise', 'Kot', 'Etek'].entries()) {
    const result = within(screen.getByTestId(`outfit-${index + 1}`));
    expect(result.getByText(name)).toBeOnTheScreen();
    expect(result.getByLabelText('Ceket fotoğrafı')).toBeOnTheScreen();
    expect(result.getByText(index === 0 ? reason : pairReason)).toBeOnTheScreen();
  }
  expect(screen.queryByText(/Kaban|Dolap dışı|Tekrar|Fazla|Şort/)).toBeNull();
});

test.each([
  [[shirt], /bir alt parça.*tek parça/], [[jeans], /bir üst parça.*tek parça/], [[], /üst ve alt.*tek parça/],
] as const)('eksik kategoriyi gösterir ve fotoğraf ekranını açar (%#)', async (items, message) => {
  await open(...items);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText(message)).toBeOnTheScreen();
  expect(rank).not.toHaveBeenCalled();
  await press('Parça ekle');
  expect(screen.getByText('Fotoğraf çek')).toBeOnTheScreen();
});

test('seçili gömleği dışarıda bırakacak tek parça seçeneğini sunmaz', async () => {
  await open(shirt, dress);
  await press('Gömlek');
  await press('Bu parçayla kombin öner');
  await press('Seçmeden devam et');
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
  await press('Seçmeden devam et');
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
  await press('Seçmeden devam et');
  await press('Dolaba dön');
  await press('Kaban');
  await press('Bu parçayla kombin öner');
  await press('Seçmeden devam et');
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
  await press('Seçmeden devam et');
  expect(screen.queryByText(reason)).toBeNull();
  expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
  expect(screen.getByText('Elbise')).toBeOnTheScreen();
  await press('Tekrar dene');
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(screen.queryByText('Temel öneri')).toBeNull();
});

test('çevrimdışıyken seçimi korur, renk uyumuna göre ilk üç adayı kayıtlı fotoğraflarla gösterir', async () => {
  await open(shirt, { ...jeans, color: 'red' }, { ...garment(6, 'Etek', 'bottom'), color: 'beige' },
    garment(7, 'Şort', 'bottom'), { ...garment(8, 'Tayt', 'bottom'), color: 'unknown' }, dress);
  await press('Gömlek');
  globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
  await press('Bu parçayla kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  for (const [index, name] of ['Şort', 'Etek', 'Kot'].entries()) {
    const card = within(screen.getByTestId(`outfit-${index + 1}`));
    expect(card.getByLabelText('Gömlek fotoğrafı')).toHaveProp('source', { uri: 'data:image/jpeg;base64,AQ==' });
    expect(card.getByLabelText(`${name} fotoğrafı`)).toBeOnTheScreen();
  }
  expect(screen.queryByText(/Elbise|Tayt|4\. kombin/)).toBeNull();
});

test.each([
  response({ status: 'fallback' }), response({ status: 'rate_limited' }),
  response({}, 503), response(null), response({ status: 'ready', results: [] }), response({ status: 'failed' }),
  { ok: true, json: async () => { throw new SyntaxError(); } },
])('model sonucu yoksa bilinmeyen renkte de temel öneri sunar (%#)', async reply => {
  await open({ ...dress, color: 'unknown' });
  rank.mockResolvedValueOnce(reply);
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
  expect(screen.getByText('Elbise')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeOnTheScreen();
});

test('istemci süresi dolunca temel öneri gösterir ve geç gelen yanıtı yok sayar', async () => {
  jest.useFakeTimers();
  try {
    await open(dress);
    let finish!: () => void;
    rank.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response(single)); }));
    await press('Kombin öner');
    await press('Seçmeden devam et');
    await act(async () => { jest.advanceTimersByTime(120_000); });
    expect(rank.mock.calls[0][1].signal.aborted).toBe(false);
    await act(async () => { jest.advanceTimersByTime(25_000); });
    expect(rank.mock.calls[0][1].signal.aborted).toBe(true);
    expect(screen.getByText('Temel öneri')).toBeOnTheScreen();
    await act(async () => finish());
    expect(screen.queryByText(reason)).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test('yetkisiz isteği temel öneriye dönüştürmez', async () => {
  await open(dress);
  rank.mockResolvedValueOnce(response({}, 401));
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(screen.getByText('Kombin önerileri alınamadı.')).toBeOnTheScreen();
  expect(screen.queryByText('Temel öneri')).toBeNull();
});

test('aksesuarın rengi bilinmiyorsa üst ve altın renklerini karşılaştırır', async () => {
  await open(shirt, { ...jeans, color: 'red' }, { ...garment(6, 'Etek', 'bottom'), color: 'gray' },
    { ...garment(7, 'Çanta', 'accessory'), color: 'unknown' });
  rank.mockResolvedValueOnce(response({ status: 'fallback' }));
  await press('Çanta');
  await press('Bu parçayla kombin öner');
  await press('Seçmeden devam et');
  const first = within(screen.getByTestId('outfit-1'));
  expect(first.getByText('Etek')).toBeOnTheScreen();
  expect(first.getByText('Çanta')).toBeOnTheScreen();
});

async function selectAnkara() {
  await press('İl seç');
  await fireEvent.changeText(screen.getByLabelText('İl ara'), 'ank');
  await press('Ankara');
}

const winterDress: Garment = { ...garment(6, 'Kışlık', 'one_piece'), features: { seasons: ['winter'] } };

test.each([response(single), response({}, 429), response({}, 408), new TypeError('offline')])(
  'eksik yanıt, kota ve bağlantı sorunlarında mevsim sırasını korur (%#)', async reply => {
    await open(dress, winterDress);
    if (reply instanceof Error) rank.mockRejectedValueOnce(reply);
    else rank.mockResolvedValueOnce(reply);
    await press('Kombin öner');
    await press('Kış');
    await press('İş');
    expect(JSON.parse(rank.mock.calls[0][1].body)).toMatchObject({
      rankingVersion: 2, season: 'winter', context: { event: 'work' },
      candidates: [{ code: 'C1', garmentIds: [winterDress.id] }, { code: 'C2', garmentIds: [dress.id] }],
    });
    expect(within(screen.getByTestId('outfit-1')).getByText('Kışlık')).toBeOnTheScreen();
    expect(within(screen.getByTestId('outfit-2')).getByText('Elbise')).toBeOnTheScreen();
    expect(screen.queryByText(reason)).toBeNull();
    await press('Tekrar dene');
    expect(rank.mock.calls[1][1].body).toBe(rank.mock.calls[0][1].body);
    await press('Dolaba dön');
    await press('Kombin öner');
    await press('Seçmeden devam et');
    expect(JSON.parse(rank.mock.calls[2][1].body)).not.toHaveProperty('season');
  });

test('güncel hava önceki mevsim seçimini geçersiz kılar', async () => {
  await open(dress, winterDress);
  weather.mockResolvedValue(response({ tempC: 30, rain: false }));
  await press('Kombin öner');
  await press('Kış');
  await selectAnkara();
  expect(screen.queryByRole('button', { name: 'Kış' })).toBeNull();
  await press('Seçmeden devam et');
  expect(JSON.parse(rank.mock.calls[0][1].body)).not.toHaveProperty('season');
  expect(within(screen.getByTestId('outfit-1')).getByText('Elbise')).toBeOnTheScreen();
});

test('adayları izinli oturum puanlarıyla sıralar ve izin kapanınca puan göndermez', async () => {
  const red = { ...winterDress, color: 'red' };
  const account = await open(dress, red);
  jest.mocked(listFavorites).mockResolvedValueOnce([{ id: 'saved', garments: [red] }]);
  await press('Kombin öner');
  await fireEvent(consent(), 'valueChange', true);
  account.setRecentOutfits([dress.id]);
  let finish!: () => void;
  rank.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response({}, 503)); }));
  await press('Seçmeden devam et');
  expect(JSON.parse(rank.mock.calls[0][1].body)).toEqual({
    version: '9007199254740993', rankingVersion: 2,
    candidates: [{ code: 'C1', garmentIds: [red.id] }, { code: 'C2', garmentIds: [dress.id] }],
    signalsByCode: { C1: { favorite: 100, novelty: 100 }, C2: { favorite: 0, novelty: 0 } },
  });
  await fireEvent(consent(), 'valueChange', false);
  await act(async () => finish());
  expect(rank).toHaveBeenCalledTimes(1);
  expect(within(screen.getByTestId('outfit-1')).getByText('Kışlık')).toBeOnTheScreen();
  expect(account.cache.recentOutfits).toBeUndefined();
  await press('Tekrar dene');
  expect(JSON.parse(rank.mock.calls[1][1].body)).not.toHaveProperty('signalsByCode');
});

test.each([9, 10, 24, 25])('%i °C ve yağışta yerel sıralama konumu paylaşmaz', async tempC => {
  await open(dress, jacket, { ...coat, subtype: 'coat' },
    { ...garment(6, 'Sandalet', 'footwear'), subtype: 'sandals' },
    { ...garment(7, 'Bot', 'footwear'), subtype: 'boots', color: 'red' });
  weather.mockResolvedValue(response({ tempC, rain: true }));
  rank.mockRejectedValueOnce(new Error());
  await press('Kombin öner');
  await selectAnkara();
  expect(JSON.parse(weather.mock.calls[0][1].body)).toEqual({ provinceId: 6 });
  expect(screen.getByText(`Ankara · ${tempC} °C · Yağışlı`)).toBeOnTheScreen();
  await press('İş');
  const body = JSON.parse(rank.mock.calls[0][1].body);
  expect(body.context).toEqual({ event: 'work', weather: { tempC, rain: true } });
  expect(body.candidates.length).toBeLessThanOrEqual(4);
  const first = within(screen.getByTestId('outfit-1'));
  expect(first.getByText('Bot')).toBeOnTheScreen();
  if (tempC === 25) expect(first.queryByText(/Kaban|Ceket/)).toBeNull();
  else expect(first.getByText(tempC === 9 ? 'Kaban' : 'Ceket')).toBeOnTheScreen();
  expect(screen.queryByTestId('outfit-4')).toBeNull();
});

test('sıcakta seçili kabanı yerel sonuçlarda korur', async () => {
  await open(dress, coat);
  weather.mockResolvedValue(response({ tempC: 25, rain: false }));
  rank.mockRejectedValueOnce(new Error());
  await press('Kaban');
  await press('Bu parçayla kombin öner');
  await selectAnkara();
  await press('Seçmeden devam et');
  expect(within(screen.getByTestId('outfit-1')).getByText('Kaban')).toBeOnTheScreen();
  expect(JSON.parse(rank.mock.calls[0][1].body).context).toEqual({ weather: { tempC: 25, rain: false } });
});

test('hava alınamazsa uyarır ve stil ile etkinliği korur', async () => {
  await open(dress);
  await fireEvent.press(screen.getByText('Hesap'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Klasik' }));
  await press('Dolaba dön');
  weather.mockResolvedValue(response(null, 503));
  await press('Kombin öner');
  await selectAnkara();
  await press('İş');
  expect(screen.getByText(/Hava durumu alınamadı/)).toBeOnTheScreen();
  expect(JSON.parse(rank.mock.calls[0][1].body).context).toEqual({ event: 'work', style: 'classic' });
});

test('retryWork', async () => {
  const anchorId = jeans.id;
  await open(garment(6, 'Tişört', 'top'), { ...shirt, subtype: 'shirt', color: 'red' }, jeans, dress);
  await press('Kot');
  await press('Bu parçayla kombin öner');
  expect(rank).not.toHaveBeenCalled();
  rank.mockRejectedValueOnce(new TypeError('offline'));
  await press('İş');
  const first = within(screen.getByTestId('outfit-1'));
  expect(first.getByText('Gömlek')).toBeOnTheScreen();
  expect(first.getByText('Kot')).toBeOnTheScreen();
  expect(first.getByText(/Gömlek.*iş/)).toBeOnTheScreen();
  const body = JSON.parse(rank.mock.calls[0][1].body);
  const offlineFirst = body.candidates.find((item: { garmentIds: string[] }) => item.garmentIds.includes(shirt.id));
  expect(offlineFirst.garmentIds).toContain(anchorId);
  await press('Tekrar dene');
  const retryBody = JSON.parse(rank.mock.calls[1][1].body);
  expect(retryBody.context.event).toBe('work');
  expect(retryBody).toEqual(body);
  await press('Dolaba dön');
  await press('Kombin öner');
  expect(rank).toHaveBeenCalledTimes(2);
  await press('Seçmeden devam et');
  expect(JSON.parse(rank.mock.calls[2][1].body)).not.toHaveProperty('context');
});

test('hesapta seçilen stil etkinliksiz isteğe eklenir ve yenileme ile kaldırılır', async () => {
  await open(shirt, jeans);
  await fireEvent.press(screen.getByText('Hesap'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Klasik' }));
  expect(screen.getByRole('radio', { name: 'Klasik', checked: true })).toBeOnTheScreen();
  await press('Dolaba dön');
  await press('Kombin öner');
  await press('Seçmeden devam et');
  expect(JSON.parse(rank.mock.calls[0][1].body).context).toEqual({ style: 'classic' });
  await press('Dolaba dön');
  await fireEvent.press(screen.getByText('Hesap'));
  await press('Stili yenile');
  expect(screen.getByRole('radio', { name: 'Tercih yok', checked: true })).toBeOnTheScreen();
  await press('Dolaba dön');
  await press('Kombin öner');
  await press('İş');
  expect(JSON.parse(rank.mock.calls[1][1].body).context).toEqual({ event: 'work' });
});

test('eşit etkinlik puanında renk uyumunu ve kayıtlı Türkçe alt türü kullanır', async () => {
  await open({ ...shirt, subtype: 'Gömlek', color: 'red' },
    { ...garment(6, 'Mavi üst', 'top'), subtype: 'Gömlek' }, jeans);
  rank.mockResolvedValueOnce(response({}, 429));
  await press('Kombin öner');
  await press('İş');
  const first = within(screen.getByTestId('outfit-1'));
  expect(first.getByText('Mavi üst')).toBeOnTheScreen();
  expect(first.getByText(/Gömlek iş için uygun.*Aynı rengin/)).toBeOnTheScreen();
});

test.each([['Günlük', 'daily'], ['Okul', 'school'], ['Davet', 'occasion']])(
  '%s seçimini gönderir, eşleşme yoksa renk uyumunu kullanır', async (label, event) => {
    await open({ ...shirt, color: 'red' }, garment(6, 'Kazak', 'top'), jeans);
    rank.mockRejectedValueOnce(new TypeError('offline'));
    await press('Kombin öner');
    await press(label);
    expect(JSON.parse(rank.mock.calls[0][1].body).context).toEqual({ event });
    const first = within(screen.getByTestId('outfit-1'));
    expect(first.getByText('Kazak')).toBeOnTheScreen();
    expect(first.getByText(/Aynı rengin/)).toBeOnTheScreen();
  });
