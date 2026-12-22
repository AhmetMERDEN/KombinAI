import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import jpeg from 'npm:jpeg-js@0.4.4';
import { isAnalysisOutput, type PhotoAnalysis } from '../_shared/domain.ts';
import { analyzePhoto } from '../_shared/model.ts';

const limit = 5 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function reject(status: number) {
  return new Response(null, { status });
}

async function readBody(request: Request, maxBytes: number) {
  if (Number(request.headers.get('content-length')) > maxBytes) throw reject(413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    for await (const chunk of request.body) {
      size += chunk.length;
      if (size > maxBytes) throw reject(413);
      chunks.push(chunk);
    }
  }
  return size ? new Uint8Array(await new Blob(chunks).arrayBuffer()) : null;
}

async function readCorrections(request: Request) {
  const bytes = await readBody(request, 2048);
  if (!bytes) return null;
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw reject(415);
  let labels;
  try {
    labels = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw reject(400);
  }
  if (!isAnalysisOutput(labels) || labels.category === null) throw reject(400);
  return labels;
}

async function readPhoto(request: Request) {
  const bytes = await readBody(request, limit);
  if (!bytes) return null;
  if (request.headers.get('content-type') !== 'image/jpeg') throw reject(415);
  return decodePhoto(bytes);
}

function decodePhoto(bytes: Uint8Array) {
  if (bytes.length > limit || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw reject(415);
  try {
    const { width, height, data } = jpeg.decode(bytes, {
      useTArray: true, tolerantDecoding: false, maxResolutionInMP: 2.56, maxMemoryUsageInMB: 64,
    });
    if (!width || !height || Math.max(width, height) > 1600) throw reject(415);
    // Only pixels reach the encoder, even if a client submitted EXIF or comments.
    return { bytes, pixels: { width, height, data } };
  } catch {
    throw reject(415);
  }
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
    if (!draftId || !uuid.test(draftId)) return reject(400);
    if (action === 'confirm') {
      const corrections = await readCorrections(request);
      const { data: garment, error } = await server.rpc('confirm_photo', {
        owner_id: user.id, draft_id: draftId, corrections,
      });
      if (error) throw error;
      if (!garment) return reject(404);
      return Response.json({ draftId, status: 'confirmed', garment }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (action !== 'analyze' && action !== 'discard') return reject(400);
    let photo = action === 'analyze' ? await readPhoto(request) : null;
    const digest = photo && await hash(photo.bytes);

    async function intake(operation: string, contentHash = digest) {
      const { data, error } = await server.rpc('photo_intake', {
        owner_id: user!.id, draft_id: draftId, operation, digest: contentHash,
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
    if (photo && !draft.uploaded) {
      const { error } = await bucket.upload(draft.path, photo.bytes, { contentType: 'image/jpeg', upsert: false });
      if (error) {
        // A concurrent request or a lost response can leave the object already stored.
        const { data } = await bucket.download(draft.path);
        if (!data || await hash(new Uint8Array(await data.arrayBuffer())) !== digest) throw error;
      }
      await intake('complete');
    }
    // Older clients did not disclose sending photos to Gemini.
    if (request.headers.get('X-Photo-Analysis') !== 'gemini') {
      return Response.json({ draftId, status: 'uploaded', expiresAt: draft.expiresAt });
    }
    function analysisResponse(result: PhotoAnalysis) {
      return Response.json({ draftId, ...result, expiresAt: draft.expiresAt }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    async function readyCard() {
      const { data, error } = await server.from('photo_drafts').select('analysis_labels')
        .eq('account_id', user!.id).eq('id', draftId).single();
      if (error) throw error;
      const labels = data.analysis_labels;
      if (!labels) return null;
      if (!isAnalysisOutput(labels) || labels.category === null) throw reject(503);
      return analysisResponse({ status: 'ready', labels });
    }

    if (draft.uploaded) {
      const cached = await readyCard();
      if (cached) return cached;
    }
    if (!photo) {
      const { data, error } = await bucket.download(draft.path);
      if (error || !data) throw reject(503);
      photo = decodePhoto(new Uint8Array(await data.arrayBuffer()));
    }
    const { data: allowed, error: quotaError } = await server.rpc('take_photo_analysis', { owner_id: user.id });
    if (quotaError) throw reject(503);
    const result: PhotoAnalysis = allowed === true
      ? await analyzePhoto(jpeg.encode(photo.pixels, 85).data, Deno.env.get('GEMINI_API_KEY'))
      : { status: 'rate_limited' };
    // Discard, expiry or account closure can happen during the model call.
    const { data: recorded, error: recordError } = await server.rpc('record_photo_analysis', {
      owner_id: user.id, draft_id: draftId, labels: result.status === 'ready' ? result.labels : null,
    });
    if (recordError) throw recordError;
    if (recorded) return analysisResponse(result);
    await intake('reserve', null);
    return await readyCard() ?? reject(404);
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
