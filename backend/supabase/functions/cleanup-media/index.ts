import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import { reject } from '../_shared/request.ts';

Deno.serve(async request => {
  if (request.method !== 'POST') return reject(405);
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key || request.headers.get('authorization') !== `Bearer ${key}`) return reject(403);

  const params = new URL(request.url).searchParams;
  const owner = params.get('account');
  if (params.size && (params.size !== 1 || !owner ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(owner))) return reject(400);

  const server = createClient(Deno.env.get('SUPABASE_URL')!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const scope = { owner_id: owner };
    const { data: paths, error } = await server.rpc('prepare_media_cleanup', scope);
    if (error) throw error;
    if (paths.length) {
      const result = await server.storage.from('wardrobe-photos').remove(paths);
      if (result.error) throw result.error;
    }
    const ready = await server.rpc('finish_media_cleanup', { ...scope, removed: paths });
    if (ready.error) throw ready.error;
    let failed = false;
    for (const id of ready.data) {
      const { error } = await server.auth.admin.deleteUser(id);
      if (error && error.status !== 404) failed = true;
    }
    return new Response(null, { status: failed ? 503 : 204 });
  } catch {
    return reject(503);
  }
});
