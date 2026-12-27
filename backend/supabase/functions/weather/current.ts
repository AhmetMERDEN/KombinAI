import type { Weather } from '../_shared/context.ts';
import { provinces } from '../_shared/provinces.ts';

export type { Weather } from '../_shared/context.ts';

export function validProvinceId(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= provinces.length;
}

export async function currentWeather(provinceId: number, signal: AbortSignal): Promise<Weather | null> {
  if (!validProvinceId(provinceId) || signal.aborted) return null;
  const { lat, lon } = provinces[provinceId - 1];
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lon),
    current: 'temperature_2m,precipitation', timeformat: 'unixtime',
  }).toString();

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 5000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'error' });
    if (!response.ok) return null;
    const { current, current_units: units } = await response.json();
    if (controller.signal.aborted || units?.time !== 'unixtime' ||
        units.temperature_2m !== '°C' || units.precipitation !== 'mm') return null;
    const { time, temperature_2m: tempC, precipitation } = current;
    const age = Date.now() - time * 1000;
    if (!Number.isSafeInteger(time) || age < 0 || age > 7200000 ||
        !Number.isFinite(tempC) || tempC < -90 || tempC > 60 ||
        !Number.isFinite(precipitation) || precipitation < 0) return null;
    return { tempC, rain: precipitation > 0 };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
