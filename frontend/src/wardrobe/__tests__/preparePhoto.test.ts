/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageManipulator } from 'expo-image-manipulator';

import { preparePhoto } from '../preparePhoto';

const mockDelete = jest.fn();
const mockBytes = jest.fn();
let mockSize: number;
jest.mock('expo-file-system', () => ({
  File: function (uri: string) {
    return { size: mockSize, bytes: mockBytes, delete: () => mockDelete(uri) };
  },
}));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' },
}));

const source = 'file:///picker/photo.jpg';
const output = 'file:///cache/ImageManipulator/output.jpg';
const gps = readFileSync(join(__dirname, 'fixtures/gps.jpg'));
const limit = 5 * 1024 * 1024;
const image = { saveAsync: jest.fn(), release: jest.fn() };
const context = { renderAsync: jest.fn(), release: jest.fn(), crop: jest.fn() };

beforeEach(() => {
  jest.resetAllMocks();
  (ImageManipulator.manipulate as jest.Mock).mockReturnValue(context);
  context.renderAsync.mockResolvedValue(image);
  image.saveAsync.mockResolvedValue({ uri: output, width: 1200, height: 600 });
  mockSize = gps.length;
  mockBytes.mockResolvedValue(new Uint8Array(gps));
});

test('yönü uygulayan yerel çözücüye sınır verir, JPEG çıktısında kalan EXIF ve GPS bölümünü kaldırır', async () => {
  // Simulate a native encoder retaining APP1. The synthetic fixture has orientation 6 and GPS 1°N, 2°E.
  const bytes = await preparePhoto(source);
  expect(ImageManipulator.manipulate).toHaveBeenCalledWith(source, { maxWidth: 1600, maxHeight: 1600 });
  expect(image.saveAsync).toHaveBeenCalledWith(expect.objectContaining({ format: 'jpeg' }));
  const start = gps.indexOf(Buffer.from([0xff, 0xe1]));
  expect(start).toBeGreaterThan(0);
  expect(gps.toString('ascii', start + 4, start + 8)).toBe('Exif');
  const end = start + 2 + gps.readUInt16BE(start + 2);
  expect(Buffer.from(bytes)).toEqual(Buffer.concat([gps.subarray(0, start), gps.subarray(end)]));
  expect(mockDelete).toHaveBeenCalledWith(output);
  expect(image.release).toHaveBeenCalled();
  expect(context.release).toHaveBeenCalled();
});

test('kırpımı yönü düzeltilmiş piksel sınırlarına yuvarlar ve geçici dosyayı siler', async () => {
  const first = { width: 101, height: 50, release: jest.fn() };
  context.renderAsync.mockResolvedValueOnce(first);
  await preparePhoto(source, { x: 0.5, y: 0.1, width: 0.5, height: 0.5 });
  expect(context.crop).toHaveBeenCalledWith({ originX: 50, originY: 5, width: 51, height: 25 });
  expect(first.release).toHaveBeenCalled();
  expect(image.release).toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledWith(output);
});

test.each(['bozuk JPEG', 'desteklenmeyen dosya'])('%s çözülemezse kayıt yapmaz', async reason => {
  context.renderAsync.mockRejectedValue(new Error(reason));
  await expect(preparePhoto(source)).rejects.toThrow();
  expect(image.saveAsync).not.toHaveBeenCalled();
  expect(context.release).toHaveBeenCalled();
});

test.each([0, limit + 1])('geçersiz boyuttaki çıktıyı belleğe almadan siler (%i bayt)', async size => {
  mockSize = size;
  await expect(preparePhoto(source)).rejects.toThrow();
  expect(mockBytes).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledWith(output);
});

test.each([
  Uint8Array.of(1, 2, 3),
  Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0xff, 0xd9),
  new Uint8Array(gps.subarray(0, -2)),
])('bozuk JPEG çıktısını reddeder ve siler (%#)', async bytes => {
  mockSize = bytes.length;
  mockBytes.mockResolvedValue(bytes);
  await expect(preparePhoto(source)).rejects.toThrow();
  expect(mockDelete).toHaveBeenCalledWith(output);
});

test('1.600 pikseli aşan çıktıyı reddeder', async () => {
  image.saveAsync.mockResolvedValue({ uri: output, width: 800, height: 1601 });
  await expect(preparePhoto(source)).rejects.toThrow();
  expect(mockDelete).toHaveBeenCalledWith(output);
});
