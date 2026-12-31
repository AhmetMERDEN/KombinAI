import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Accelerometer } from 'expo-sensors';
import { assess, measure } from '../liveQuality';
import { StudioCamera } from '../StudioCamera';

const good = { light: true, sharp: true, still: true, single: true, full: true,
  aligned: true, stable: true, fresh: true };

test('her sinyal zorunlu, eski kare diğer uyarıları geçersiz kılar', () => {
  expect(assess(good)).toEqual({ ready: true, hint: 'Çekime hazır' });
  for (const key of Object.keys(good)) {
    for (const value of [false, undefined]) {
      expect(assess({ ...good, [key]: value }).ready).toBe(false);
    }
  }
  expect(assess({ ...good, fresh: false, light: false }).hint).toBe('Görüntü bekleniyor');
});

function shirt(background = 210, fabric = 80, sleeve = 20) {
  return Array.from({ length: 3072 }, (_, i) => {
    const y = Math.floor(i / 48);
    return y >= 12 && y < 50 && Math.abs(i % 48 - 23.5) < (y < 24 ? sleeve : 12)
      ? fabric : background;
  });
}
const top = shirt();
const pair = top.map((v, i) => Math.abs(i % 48 - 23.5) < 3 ? 210 : v);

test('ışık, kesik kol, iki ürün, sarsıntı ve bulanıklığı ayırır', () => {
  expect(measure(top, top)).toMatchObject({ light: true, sharp: true, still: true,
    single: true, full: true, centered: true });
  expect(measure(top, null).still).toBe(false);
  expect(measure(shirt(48, 0), top).light).toBe(false);
  expect(measure(shirt(253, 30), top).light).toBe(false);
  expect(measure(shirt(210, 80, 24), top).full).toBe(false);
  expect(measure(pair, top).single).toBe(false);
  const moved = top.map((_, i) => top[i + 48 * 6] ?? 210);
  expect(measure(moved, top)).toMatchObject({ still: false, centered: false });
  const blurred = top.map((_, i) => {
    let sum = 0;
    for (let x = -2; x <= 2; x++) {
      for (let y = -2; y <= 2; y++) sum += top[i + x + 48 * y] ?? 210;
    }
    return Math.round(sum / 25);
  });
  expect(measure(blurred, blurred).sharp).toBe(false);
  expect(assess({ ...good, ...measure(shirt(48, 0, 24), top), aligned: false }).hint)
    .toBe('Işığı düzenleyin');
});

const mockSample = jest.fn();
const mockStop = jest.fn();
jest.mock('../studioFrames', () => ({
  studioFrames: { sample: () => mockSample(), stop: () => mockStop() },
}));
jest.mock('expo-camera', () => ({
  CameraView: ({ ref, ...props }: { ref: { current: unknown } }) => {
    const { View } = jest.requireActual('react-native');
    ref.current = { takePictureAsync: async () => ({ uri: 'file:///manual.jpg' }) };
    return <View testID="camera" {...props} />;
  },
}));
jest.mock('expo-sensors', () => ({
  Accelerometer: { isAvailableAsync: async () => true, setUpdateInterval: jest.fn(),
    addListener: jest.fn(() => ({ remove: jest.fn() })) },
}));

async function tick(ms: number) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}
async function open() {
  jest.useFakeTimers();
  const capture = jest.fn();
  await render(<StudioCamera onCapture={capture} onCancel={jest.fn()} />);
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  const sample = jest.mocked(Accelerometer.addListener).mock.calls[0][0];
  await act(() => sample({ x: 0, y: 0, z: 1, timestamp: 1 }));
  return capture;
}
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  mockSample.mockReset();
});

test('sensör veya kare kesilirse hazır kalkar, çekim çalışır', async () => {
  mockSample.mockResolvedValue(top);
  const capture = await open();
  await tick(500);
  expect(screen.getByText('Çekime hazır')).toBeTruthy();
  await tick(501);
  expect(screen.queryByText('Çekime hazır')).toBeNull();
  mockSample.mockResolvedValue(shirt(48, 0, 24));
  await tick(250);
  expect(screen.getByText('Işığı düzenleyin')).toBeTruthy();
  mockSample.mockReturnValue(new Promise(() => {}));
  await tick(520);
  expect(screen.getByText('Görüntü bekleniyor')).toBeTruthy();
  await fireEvent.press(screen.getByText('Çek'));
  expect(capture).toHaveBeenCalledWith('file:///manual.jpg', 'flat');
});

test('sürekli yavaş akışı seyrekleştirir ve manuel rehbere döner', async () => {
  mockSample.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(top), 360)));
  await open();
  await tick(6000);
  expect(mockSample.mock.calls.length).toBeLessThan(12);
  expect(mockStop).toHaveBeenCalled();
  expect(screen.getByText('Kıyafetin tamamını çerçeveye alın')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Çek' })).toBeEnabled();
});
