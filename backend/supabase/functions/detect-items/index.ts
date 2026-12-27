import { authenticate, readBody, reject } from '../_shared/request.ts';
import { limit } from '../clean-photo/clean.ts';
import { detectRegions } from './regions.ts';

const headers = { 'Cache-Control': 'no-store' };

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);
    if (request.headers.get('X-Item-Detection') !== 'local') return reject(403);
    const { data, error } = await server.from('accounts').select('id')
      .eq('id', user.id).eq('status', 'active').maybeSingle();
    if (error) throw error;
    if (!data) return reject(403);
    if (request.headers.get('content-type') !== 'image/jpeg') return reject(415);
    const bytes = await readBody(request, limit);
    if (!bytes) return reject(400);
    const regions = await detectRegions(bytes, request.signal);
    return Response.json(regions, { headers });
  } catch (error) {
    if (error instanceof Response) return error;
    if (request.signal.aborted) return reject(408);
    return Response.json({ status: 'retryable' }, { status: 503, headers });
  }
});
