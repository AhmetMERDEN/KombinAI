import jpeg from 'npm:jpeg-js@0.4.4';

export const limit = 5 * 1024 * 1024;

export function decode(bytes: Uint8Array) {
  if (bytes.length > limit) throw new Response(null, { status: 413 });
  try {
    if (bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error();
    const { width, height, data } = jpeg.decode(bytes, {
      useTArray: true, tolerantDecoding: false, maxResolutionInMP: 2.56, maxMemoryUsageInMB: 64,
    });
    if (!width || !height || Math.max(width, height) > 1600) throw new Error();
    return { width, height, data };
  } catch {
    throw new Response(null, { status: 415 });
  }
}

export async function cleanPhoto(bytes: Uint8Array, signal: AbortSignal): Promise<Uint8Array | null> {
  const deadline = performance.now() + 5000;
  function check() {
    signal.throwIfAborted();
    if (performance.now() >= deadline) throw new Response(null, { status: 504 });
  }
  check();
  const { width, height, data } = decode(bytes);
  check();
  const size = width * height;
  const queue = new Uint32Array(size);
  let count = 0;
  const [red, green, blue] = data;

  // Flood only the connected backdrop. Enclosed prints may share its color.
  // JPEG pixels start opaque, so alpha can mark pixels already queued.
  function visit(pixel: number) {
    const i = pixel * 4;
    if (!data[i + 3] || Math.abs(data[i] - red) > 32 ||
        Math.abs(data[i + 1] - green) > 32 || Math.abs(data[i + 2] - blue) > 32) return;
    data[i + 3] = 0;
    queue[count++] = pixel;
  }

  visit(0);
  for (let head = 0; head < count; head++) {
    if (head % 131072 === 0) {
      // Give the runtime a chance to deliver a disconnect during large fills.
      await new Promise(resolve => setTimeout(resolve, 0));
      check();
    }
    const p = queue[head];
    if (p % width) visit(p - 1);
    if (p % width !== width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p + width < size) visit(p + width);
  }
  if (size - count < Math.ceil(size * 0.01) ||
      [width - 1, size - width, size - 1].some(p => data[p * 4 + 3])) return null;
  for (let i = 0; i < count; i++) {
    const offset = queue[i] * 4;
    data[offset] = data[offset + 1] = data[offset + 2] = 255;
  }
  check();
  const preview = jpeg.encode({ width, height, data }, 85).data;
  check();
  return preview.length <= limit ? preview : null;
}
