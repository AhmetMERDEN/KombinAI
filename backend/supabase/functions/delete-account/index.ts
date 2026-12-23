import { authenticate, readBody, reject } from '../_shared/request.ts';

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);
    if (new URL(request.url).search || await readBody(request, 256)) return reject(400);

    const { data, error } = await server.rpc('request_account_deletion', { owner_id: user.id });
    if (error) throw error;
    if (data !== true) return reject(403);
    return new Response(null, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
