import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { chooseTemplate, classifyFrame } from '../liveCategory';
import { StudioCamera } from '../StudioCamera';

const mockSample = jest.fn();
const mockCapture = jest.fn();
jest.mock('../studioFrames', () => ({
  studioFrames: { sample: () => mockSample(), stop: jest.fn() },
}));
jest.mock('expo-camera', () => ({
  CameraView: ({ ref, ...props }: { ref: { current: unknown } }) => {
    const { View } = jest.requireActual('react-native');
    ref.current = { takePictureAsync: mockCapture };
    return <View testID="camera" {...props} />;
  },
}));
jest.mock('expo-sensors', () => ({ Accelerometer: { isAvailableAsync: async () => false } }));

function silhouette(inside: (x: number, y: number) => boolean) {
  return Array.from({ length: 48 * 64 }, (_, i) =>
    inside(Math.abs(i % 48 - 23.5), Math.floor(i / 48)) ? 40 : 220);
}
const top = silhouette((x, y) => y >= 12 && y < 50 && x < (y < 24 ? 20 : 12));
const pants = silhouette((x, y) => y >= 6 && y < 58 && x < 13 && (y < 24 || x > 2));
const pair = silhouette((x, y) => y >= 12 && y < 50 && x < 20 && x > 4);
const blank = Array(3072).fill(220);

test('tek belirgin silueti seçer, iki ürünü ve düşük kontrastı reddeder', () => {
  expect(classifyFrame(top)).toBe('top');
  expect(classifyFrame(pants)).toBe('bottom');
  expect(classifyFrame(silhouette((x, y) => y >= 6 && y < 58 && x < 8 + Math.abs(y - 25) / 3))).toBe('one_piece');
  expect(classifyFrame(silhouette((x, y) => y >= 6 && y < 58 &&
    (x < 11 || (y < 46 && x < 18 && (y < 16 || x > 13)))))).toBe('outerwear');
  for (const frame of [blank, pair, top.map(v => 200 + v / 10), []]) {
    expect(classifyFrame(frame)).toBeNull();
  }
  expect(chooseTemplate('top', 'bottom')).toBe('top');
  expect(chooseTemplate(null, 'bottom')).toBe('bottom');
  expect(chooseTemplate(null, null)).toBeNull();
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
async function tick(ms = 250) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}
async function open() {
  jest.useFakeTimers();
  mockSample.mockResolvedValue(top);
  await render(<StudioCamera onCapture={jest.fn()} onCancel={jest.fn()} />);
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await tick(0);
}
afterEach(() => {
  delete process.env.EXPO_PUBLIC_STUDIO_BENCHMARK;
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockSample.mockReset();
});

test('hız ölçümü yalnızca ilk dakikada zamanında dönen geçerli ızgaraları sayar', async () => {
  process.env.EXPO_PUBLIC_STUDIO_BENCHMARK = 'true';
  mockSample.mockResolvedValueOnce(null).mockResolvedValueOnce([]).mockResolvedValueOnce(blank);
  await open();
  // Allow React to commit each guide update instead of batching the entire minute.
  for (let i = 0; i < 240; i++) await tick();
  expect(screen.getByText('60 sn · 238 kare')).toBeTruthy();
  await press('Askı');
  expect(screen.queryByText('60 sn · 238 kare')).toBeNull();
});

test('dalgalanma hazır sayılmaz, üç eşleşme gerekir ve ikinci ürün seçimi hemen siler', async () => {
  const network = jest.spyOn(global, 'fetch');
  await open();
  mockSample.mockResolvedValueOnce(pants);
  await tick(750);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await tick();
  expect(screen.getByText('Üst')).toBeTruthy();
  mockSample.mockResolvedValue(pair);
  await tick();
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  expect(network).not.toHaveBeenCalled();
  expect(mockCapture).not.toHaveBeenCalled();
});

test('eski modun gecikmiş karesi sayılmaz, manuel seçim ve genel çerçeve korunur', async () => {
  let resolve!: (frame: number[]) => void;
  mockSample.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  await open();
  await press('Askı');
  resolve(top);
  await tick(250);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await tick();
  expect(screen.getByText('Üst')).toBeTruthy();
  await press('Üst');
  await press('Alt');
  const samples = mockSample.mock.calls.length;
  await tick(1000);
  expect(screen.getByText('Alt')).toBeTruthy();
  expect(mockSample).toHaveBeenCalledTimes(samples);
  await press('Alt');
  await press('Genel çerçeve');
  await tick(1000);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await press('Kategori seç');
  await press('Otomatik');
  await tick(500);
  expect(screen.getByText('Üst')).toBeTruthy();
});

test('kare akışı durunca şablon düşer ve bekleyen istek çoğalmaz', async () => {
  await open();
  await tick(500);
  expect(screen.getByText('Üst')).toBeTruthy();
  mockSample.mockReturnValueOnce(new Promise(() => {}));
  await tick(1500);
  expect(mockSample).toHaveBeenCalledTimes(4);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Çek' })).toBeEnabled();
});

test('iki sonuç arasında 500 ms aşılırsa bekleyen kare seriyi sürdüremez', async () => {
  await open();
  await tick();
  let resolve!: (frame: number[]) => void;
  mockSample.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  await tick(550);
  resolve(top);
  await tick(0);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await tick(200);
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await tick();
  expect(screen.getByText('Üst')).toBeTruthy();
});

test('otomatik yeniden seçildiğinde önceki iki tahmini kullanmaz', async () => {
  await open();
  await tick();
  await press('Kategori seç');
  await press('Otomatik');
  await tick();
  expect(screen.getByText('Kategori seç')).toBeTruthy();
  await tick();
  expect(screen.getByText('Üst')).toBeTruthy();
});
