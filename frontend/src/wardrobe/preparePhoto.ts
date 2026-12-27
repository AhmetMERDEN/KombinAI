import { File } from 'expo-file-system';
import { ImageManipulator, type ImageRef, SaveFormat } from 'expo-image-manipulator';

const maxEdge = 1600;
export const maxBytes = 5 * 1024 * 1024;

// Only inspect the native encoder's JPEG. Drop any APP1 (EXIF/XMP) before the scan.
function withoutMetadata(bytes: Uint8Array) {
  const invalid = new Error('Geçersiz JPEG');
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) throw invalid;

  let write = 2;
  for (let offset = 2; offset < bytes.length - 2;) {
    if (bytes[offset] !== 0xff) throw invalid;
    const marker = bytes[offset + 1];
    const length = bytes[offset + 2] * 256 + bytes[offset + 3];
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length - 2) throw invalid;
    if (marker === 0xda) {
      if (write === offset) return bytes;
      bytes.copyWithin(write, offset);
      return bytes.slice(0, write + bytes.length - offset);
    }
    if (marker !== 0xe1) {
      if (write !== offset) bytes.copyWithin(write, offset, end);
      write += end - offset;
    }
    offset = end;
  }
  throw invalid;
}

// SDK 58 applies orientation while decoding and limits both axes without upscaling.
// https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/#imageloadoptions
export type Region = { x: number; y: number; width: number; height: number };

async function encodeJpeg(uri: string, region?: Region) {
  const context = ImageManipulator.manipulate(uri, { maxWidth: maxEdge, maxHeight: maxEdge });
  let image: ImageRef | undefined;
  try {
    image = await context.renderAsync();
    if (region) {
      const { x, y, width, height } = region;
      const originX = Math.floor(image.width * x);
      const originY = Math.floor(image.height * y);
      context.crop({
        originX, originY,
        width: Math.min(image.width, Math.ceil(image.width * (x + width))) - originX,
        height: Math.min(image.height, Math.ceil(image.height * (y + height))) - originY,
      });
      image.release();
      image = undefined;
      image = await context.renderAsync();
    }
    return await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  } finally {
    image?.release();
    context.release();
  }
}

export async function preparePhoto(uri: string, region?: Region): Promise<Uint8Array> {
  const result = await encodeJpeg(uri, region);
  const file = new File(result.uri);
  try {
    const size = file.size;
    if (!(size > 0 && size <= maxBytes) ||
        ![result.width, result.height].every(edge => edge > 0 && edge <= maxEdge)) {
      throw new Error('Geçersiz fotoğraf boyutu');
    }
    const bytes = await file.bytes();
    if (bytes.length !== size) throw new Error('Fotoğraf okunamadı');
    return withoutMetadata(bytes);
  } finally {
    file.delete();
  }
}
