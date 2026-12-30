import type { Category } from './domain.ts';

export const limit = 5 * 1024 * 1024;

export function parseMode(raw: string | null): 'flat' | 'hanger' | 'unknown' {
  if (raw === null) return 'unknown';
  if (raw === 'flat' || raw === 'hanger') return raw;
  throw new RangeError('Invalid capture mode');
}

type Context = { category: Category; mode: ReturnType<typeof parseMode> };

export async function processImage(source: Uint8Array, signal: AbortSignal,
  action: 'segment' | 'flat-lay' | 'catalog', context?: Context, fetcher = fetch) {
  if (signal.aborted) return null;
  try {
    const response = await fetcher(`http://kombinai-segmenter:8080/${action}`, {
      method: 'POST', body: source,
      headers: {
        'Content-Type': action === 'catalog' ? 'application/octet-stream' : 'image/jpeg',
        ...(context && { 'X-Studio-Category': context.category, 'X-Studio-Mode': context.mode }),
      },
      redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    const status = response.headers.get('X-Studio-Result');
    if (status !== 'ok' && status !== 'wrinkles' && status !== 'incomplete' && status !== 'uncertain') return null;
    const size = Number(response.headers.get('content-length'));
    if (response.status !== 200 || response.headers.get('content-type') !== 'image/jpeg' ||
        !Number.isInteger(size) || size <= 0 || size > limit) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== size || (bytes.length === source.length &&
        bytes.every((value, index) => value === source[index]))) return null;
    return { bytes, status };
  } catch {
    // The caller must request a retry without storing the source.
    return null;
  }
}
