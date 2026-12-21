import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import jpeg from 'npm:jpeg-js@0.4.4';

const limit = 5 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function reject(status: number) {
  return new Response(null, { status });
}

async function readPhoto(request: Request) {
  if (Number(request.headers.get('content-length')) > limit) throw reject(413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    for await (const chunk of request.body) {
      size += chunk.length;
      if (size > limit) throw reject(413);
      chunks.push(chunk);
    }
  }
  if (!size) return null;
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  if (request.headers.get('content-type') !== 'image/jpeg' ||
      bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw reject(415);
  try {
    const { width, height } = jpeg.decode(bytes, {
      useTArray: true, tolerantDecoding: false, maxResolutionInMP: 2.56, maxMemoryUsageInMB: 64,
    });
    if (!width || !height || Math.max(width, height) > 1600) throw reject(415);
  } catch {
    throw reject(415);
  }
  return bytes;
}

async function hash(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))));
}

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return reject(401);
    const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await server.auth.getUser(token);
    if (error || !user) return reject(401);

    const query = new URL(request.url).searchParams;
    const draftId = query.get('draftId');
    const action = query.get('action');
    if (!draftId || !uuid.test(draftId) || (action !== 'analyze' && action !== 'discard')) return reject(400);
    const bytes = action === 'analyze' ? await readPhoto(request) : null;
    const digest = bytes && await hash(bytes);

    async function intake(operation: string) {
      const { data, error } = await server.rpc('photo_intake', {
        owner_id: user!.id, draft_id: draftId, operation, digest,
      });
      if (error) throw error;
      if (!data) throw reject(404);
      return data;
    }

    const bucket = server.storage.from('wardrobe-photos');
    if (action === 'discard') {
      const draft = await intake('discard');
      const { error } = await bucket.remove([draft.path]);
      if (error) throw error;
      return Response.json({ draftId, status: 'discarded' });
    }

    const draft = await intake('reserve');
    if (bytes && !draft.uploaded) {
      const { error } = await bucket.upload(draft.path, bytes, { contentType: 'image/jpeg', upsert: false });
      if (error) {
        // A concurrent request or a lost response can leave the object already stored.
        const { data } = await bucket.download(draft.path);
        if (!data || await hash(new Uint8Array(await data.arrayBuffer())) !== digest) throw error;
      }
      await intake('complete');
    }
    return Response.json({ draftId, status: 'uploaded', expiresAt: draft.expiresAt });
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
