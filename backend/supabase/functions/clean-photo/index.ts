import { authenticate, readBody, reject } from '../_shared/request.ts';
import { cleanPhoto, limit } from './clean.ts';

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);
    if (request.headers.get('X-Photo-Cleanup') !== 'white-background') return reject(403);
    const { data, error } = await server.from('accounts').select('id')
      .eq('id', user.id).eq('status', 'active').maybeSingle();
    if (error) return reject(503);
    if (!data) return reject(403);
    if (request.headers.get('content-type') !== 'image/jpeg') return reject(415);
    const bytes = await readBody(request, limit);
    if (!bytes) return reject(400);
    const preview = await cleanPhoto(bytes, request.signal);
    if (!preview) return reject(422);
    return new Response(preview, {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof Response) return error;
    if (request.signal.aborted) return reject(408);
    return reject(503);
  }
});
