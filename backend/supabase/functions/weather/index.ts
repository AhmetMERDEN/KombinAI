import { authenticate, readJson, reject } from '../_shared/request.ts';
import { currentWeather, validProvinceId } from './current.ts';

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);
    const body = await readJson(request, 1024);
    if (!body || typeof body !== 'object' || !('provinceId' in body) ||
        Object.keys(body).length !== 1 || !validProvinceId(body.provinceId)) return reject(400);

    const { data, error } = await server.from('accounts').select('id')
      .eq('id', user.id).eq('status', 'active').maybeSingle();
    if (error) return reject(503);
    if (!data) return reject(403);

    const weather = await currentWeather(body.provinceId, request.signal);
    if (!weather) return reject(503);
    return Response.json(weather, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
