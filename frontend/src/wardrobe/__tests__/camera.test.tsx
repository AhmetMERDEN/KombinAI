import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PermissionStatus } from 'expo';
import * as picker from 'expo-image-picker';
import { AppState, Linking } from 'react-native';

import { Account } from '../../../session';
import { PhotoIntakeScreen } from '../PhotoIntakeScreen';
import { sendDraft } from '../photoDraft';
import { preparePhoto } from '../preparePhoto';

const mockCapture = jest.fn();
const mockDelete = jest.fn();
jest.mock('expo-camera', () => ({
  CameraView: ({ ref, ...props }: { ref: { current: unknown } }) => {
    const { View } = jest.requireActual('react-native');
    ref.current = { takePictureAsync: mockCapture };
    return <View testID="camera" {...props} />;
  },
}));
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => 'seen' }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: class {
    uri: string;
    constructor(uri: string) { this.uri = uri; }
    delete() { mockDelete(this.uri); }
  },
}));
jest.mock('../photoDraft', () => ({ sendDraft: jest.fn() }));
jest.mock('../preparePhoto', () => ({ preparePhoto: jest.fn() }));
jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));

const raw = 'file:///cache/Camera/11111111-1111-4111-8111-111111111111.jpg';
const previous = 'data:image/jpeg;base64,AQ==';
const granted = { granted: true, canAskAgain: true, status: PermissionStatus.GRANTED, expires: 'never' } as const;
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const account = (userId: string) => new Account({ userId, accessToken: 'test', expiresAt: Date.now() + 60000 });
const intake = (owner: Account) => <PhotoIntakeScreen account={owner} initialUri={previous} onCancel={jest.fn()} onSaved={jest.fn()} />;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(picker.getCameraPermissionsAsync).mockResolvedValue(granted);
  jest.mocked(picker.launchCameraAsync).mockResolvedValue({ canceled: true, assets: null });
  mockCapture.mockResolvedValue({ uri: raw });
  jest.mocked(preparePhoto).mockResolvedValue(new Uint8Array([2]));
  await render(intake(account('a')));
});
afterEach(() => { jest.restoreAllMocks(); });

test('hazır olunca yalnızca çekilen kareyi işler, geçici dosyayı siler, yükleme yapmaz', async () => {
  await press('Yeniden çek');
  expect(screen.getByRole('button', { name: 'Çek' })).toBeDisabled();
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Çek');
  expect(preparePhoto).toHaveBeenCalledWith(raw);
  expect(mockDelete).toHaveBeenCalledWith(raw);
  expect(screen.getByLabelText('Seçilen fotoğraf')).toHaveProp('source', { uri: 'data:image/jpeg;base64,Ag==' });
  expect(sendDraft).not.toHaveBeenCalled();
});

test('analize rehber kategorisi olmadan çekim modunu gönderir', async () => {
  await press('Yeniden çek');
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Askı');
  await press('Kategori seç');
  await press('Üst');
  await press('Çek');
  await press('Analiz et');
  expect(sendDraft).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'analyze',
    'data:image/jpeg;base64,Ag==', 'hanger');
});

test('açılış hatasında sistem kamerasına geçer, iptalde önizleme kalır', async () => {
  await press('Yeniden çek');
  await fireEvent(screen.getByTestId('camera'), 'mountError');
  expect(picker.launchCameraAsync).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Seçilen fotoğraf')).toHaveProp('source', { uri: previous });
});

test('stüdyo kapalıyken sistem kamerasını açar', async () => {
  const original = process.env.EXPO_PUBLIC_STUDIO_CAMERA;
  try {
    process.env.EXPO_PUBLIC_STUDIO_CAMERA = 'false';
    await press('Yeniden çek');
    expect(picker.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('camera')).toBeNull();
  } finally {
    if (original === undefined) delete process.env.EXPO_PUBLIC_STUDIO_CAMERA;
    else process.env.EXPO_PUBLIC_STUDIO_CAMERA = original;
  }
});

test('kamera yanıt vermezse sistem kamerasını bir kez açar', async () => {
  jest.useFakeTimers();
  try {
    await press('Yeniden çek');
    await act(async () => jest.advanceTimersByTimeAsync(10000));
    await act(async () => jest.advanceTimersByTimeAsync(1));
    expect(picker.launchCameraAsync).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('işleme hatasında ham dosyayı siler ve önizlemeyi korur', async () => {
  jest.mocked(preparePhoto).mockRejectedValueOnce(new Error('invalid'));
  await press('Yeniden çek');
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Çek');
  expect(mockDelete).toHaveBeenCalledWith(raw);
  expect(screen.getByLabelText('Seçilen fotoğraf')).toHaveProp('source', { uri: previous });
  expect(screen.getByRole('alert')).toHaveTextContent(/Fotoğraf açılamadı/);
});

test('izin reddinde galeri ve ayarları sunar, dönüşte izni yeniden okur', async () => {
  jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  jest.mocked(picker.getCameraPermissionsAsync).mockResolvedValueOnce({ ...granted, granted: false, canAskAgain: false });
  const listener = jest.spyOn(AppState, 'addEventListener');
  await press('Yeniden çek');
  expect(screen.getByText('Galeriden seç')).toBeEnabled();
  await press('Ayarları aç');
  expect(Linking.openSettings).toHaveBeenCalled();
  await act(async () => listener.mock.calls.at(-1)![1]('active'));
  expect(screen.getByTestId('camera')).toBeOnTheScreen();
});

test.each(['iptal', 'arka plan', 'hesap'])('%s sonrasında geciken kareyi siler', async reason => {
  const listener = jest.spyOn(AppState, 'addEventListener');
  let finish!: () => void;
  mockCapture.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ uri: raw }); }));
  await press('Yeniden çek');
  await fireEvent(screen.getByTestId('camera'), 'cameraReady');
  await press('Çek');
  if (reason === 'iptal') await press('Vazgeç');
  if (reason === 'arka plan') await act(async () => listener.mock.calls.at(-1)![1]('background'));
  if (reason === 'hesap') await screen.rerender(intake(account('b')));
  expect(screen.queryByTestId('camera')).toBeNull();
  await act(async () => finish());
  expect(mockDelete).toHaveBeenCalledWith(raw);
  expect(preparePhoto).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Seçilen fotoğraf')).toHaveProp('source', { uri: previous });
});
