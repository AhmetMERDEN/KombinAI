import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Accelerometer } from 'expo-sensors';

import { guide } from '../captureGuide';
import { StudioCamera } from '../StudioCamera';

const mockCapture = jest.fn(async () => ({ uri: 'file:///camera.jpg' }));
jest.mock('expo-camera', () => ({
  CameraView: ({ ref, ...props }: { ref: { current: unknown } }) => {
    const { View } = jest.requireActual('react-native');
    ref.current = { takePictureAsync: mockCapture };
    return <View testID="camera" {...props} />;
  },
}));
jest.mock('expo-sensors', () => ({
  Accelerometer: { isAvailableAsync: jest.fn(), addListener: jest.fn(), setUpdateInterval: jest.fn() },
}));

test('aynı eğimi zeminde yataya, askıda dikeye göre değerlendirir', () => {
  for (const tilt of [0, 5, 45, 85, 90, null, NaN]) {
    expect(guide('flat', null, tilt).aligned).toBe(tilt === 0 || tilt === 5);
    expect(guide('hanger', null, tilt).aligned).toBe(tilt === 85 || tilt === 90);
  }
});

test('dört ayrı giysi şablonu ve ortak genel çerçeve sunar', () => {
  for (const category of ['top', 'bottom', 'one_piece', 'outerwear'] as const) {
    expect(guide('flat', category, null).template).toBe(category);
  }
  for (const category of [null, 'footwear', 'accessory'] as const) {
    expect(guide('hanger', category, null).template).toBe('general');
  }
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('mod ve sensör değişse de kategori korunur, veri kesilince manuel çekim çalışır', async () => {
  jest.useFakeTimers();
  const remove = jest.fn();
  jest.mocked(Accelerometer.isAvailableAsync).mockResolvedValue(true);
  jest.mocked(Accelerometer.addListener).mockReturnValue({ remove });
  const onCapture = jest.fn();
  const view = await render(<StudioCamera onCancel={jest.fn()} onCapture={onCapture} />);
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Kategori seç');
  await press('Üst');
  const sample = jest.mocked(Accelerometer.addListener).mock.calls[0][0];
  await act(() => sample({ x: 0, y: 0, z: -1, timestamp: 1 }));
  expect(screen.getByText('Telefon yatay')).toBeTruthy();
  await press('Askı');
  expect(screen.getByText('Telefonu dik tutun')).toBeTruthy();
  await act(() => sample({ x: 0, y: 1, z: 0, timestamp: 2 }));
  expect(screen.getByText('Telefon dik')).toBeTruthy();
  await act(() => { jest.advanceTimersByTime(1500); });
  expect(screen.getByText('Kıyafetin tamamını çerçeveye alın')).toBeTruthy();
  expect(screen.getByText('Üst')).toBeTruthy();
  await press('Çek');
  expect(onCapture).toHaveBeenCalledWith('file:///camera.jpg', 'hanger');
  await view.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

test('sensör yokken hizalama iddiası olmadan ham fotoğrafı döndürür', async () => {
  jest.mocked(Accelerometer.isAvailableAsync).mockResolvedValue(false);
  const onCapture = jest.fn();
  await render(<StudioCamera onCancel={jest.fn()} onCapture={onCapture} />);
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Askı');
  expect(screen.getByText('Kıyafetin tamamını çerçeveye alın')).toBeTruthy();
  await press('Çek');
  expect(mockCapture).toHaveBeenCalledWith({ exif: false });
  expect(onCapture).toHaveBeenCalledWith('file:///camera.jpg', 'hanger');
});
