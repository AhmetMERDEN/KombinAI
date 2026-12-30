import jpeg from 'npm:jpeg-js@0.4.4';
import { Buffer } from 'node:buffer';
import { isAnalysisOutput, type PhotoAnalysis } from '../_shared/domain.ts';
import { catalogPhoto, catalogPreview } from '../_shared/catalog.ts';
import { modelTimeoutMs } from '../_shared/modelTimeout.ts';
import { analyzePhoto } from '../_shared/model.ts';
import { authenticate, readBody, readJson, reject } from '../_shared/request.ts';

const limit = 5 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readCorrections(request: Request) {
  const labels = await readJson(request, 2048);
  if (labels === undefined) return null;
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

async function processImage(source: Uint8Array, signal: AbortSignal, action: 'segment' | 'flat-lay' | 'catalog') {
  try {
    const response = await fetch(`http://kombinai-segmenter:8080/${action}`, {
      method: 'POST', body: source, headers: { 'Content-Type': action === 'catalog' ? 'application/octet-stream' : 'image/jpeg' },
      redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    const size = Number(response.headers.get('content-length'));
    if (!response.ok || response.headers.get('content-type') !== 'image/jpeg' ||
        !(size > 0 && size <= limit)) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length === size ? decodePhoto(bytes).bytes : null;
  } catch {
    // The user can still review and confirm the original when segmentation is unavailable.
    return null;
  }
}

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);

    const query = new URL(request.url).searchParams;
    const draftId = query.get('draftId');
    const action = query.get('action');
    if (!draftId || !uuid.test(draftId)) return reject(400);
    if (action === 'confirm' || action === 'confirm-crop') {
      const corrections = await readCorrections(request);
      if (action === 'confirm-crop') {
        if (!corrections) return reject(400);
        // Manual review supplies the labels. A lost response must still reach
        // confirm_photo, which returns the original garment on retries.
        const { error } = await server.rpc('record_photo_analysis', {
          owner_id: user.id, draft_id: draftId, labels: corrections,
        });
        if (error) throw error;
      }
      const { data: garment, error } = await server.rpc('confirm_photo', {
        owner_id: user.id, draft_id: draftId, corrections,
      });
      if (error) throw error;
      if (!garment) return reject(404);
      return Response.json({ draftId, status: 'confirmed', garment }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (action !== 'analyze' && action !== 'discard' && action !== 'crop') return reject(400);
    if (action === 'crop' && (request.headers.has('X-Photo-Analysis') ||
        request.headers.has('X-Photo-Cleanup'))) return reject(403);
    const mode = request.headers.get('X-Photo-Cleanup');
    const cleanup = action === 'analyze' && (mode === 'segment' || mode === 'catalog');
    if (cleanup && request.headers.get('X-Photo-Analysis') !== 'gemini') return reject(403);
    let photo = action !== 'discard' ? await readPhoto(request) : null;
    if ((cleanup || action === 'crop') && !photo) return reject(400);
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
    if (action === 'crop' && !draft.uploaded) {
      // Leave an hour for scheduled cleanup, even when the phone goes offline.
      // A retry must never move the deadline forward.
      const deadline = new Date(Date.now() + 23 * 3600000).toISOString();
      const { error } = await server.from('photo_drafts').update({ expires_at: deadline })
        .eq('account_id', user.id).eq('id', draftId).gt('expires_at', deadline);
      if (error) throw error;
    }
    async function storedBytes() {
      const { data, error } = await bucket.download(draft.path);
      if (error || !data) throw reject(503);
      return new Uint8Array(await data.arrayBuffer());
    }

    async function upload(bytes: Uint8Array) {
      const { error } = await bucket.upload(draft.path, bytes, { contentType: 'image/jpeg', upsert: false });
      if (error) {
        // A concurrent request or a lost response can leave the object already stored.
        const stored = await storedBytes();
        if (!cleanup && await hash(stored) !== digest) throw error;
        bytes = stored;
      }
      await intake('complete');
      return bytes;
    }
    if (photo && !draft.uploaded && !cleanup) await upload(photo.bytes);
    if (action === 'crop') return Response.json({ draftId, status: 'uploaded' });
    // Older clients did not disclose sending photos to Gemini.
    if (request.headers.get('X-Photo-Analysis') !== 'gemini') {
      return Response.json({ draftId, status: 'uploaded', expiresAt: draft.expiresAt });
    }
    async function analysisResponse(result: PhotoAnalysis, saved?: Uint8Array) {
      let preview;
      if (cleanup && result.status === 'ready') {
        const bytes = saved ?? await storedBytes();
        if (await hash(bytes) !== digest) preview = Buffer.from(bytes).toString('base64');
      }
      return Response.json({ draftId, ...result, preview, expiresAt: draft.expiresAt }, {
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
      photo = decodePhoto(await storedBytes());
    }
    const { data: allowed, error: quotaError } = await server.rpc('take_photo_analysis', { owner_id: user.id });
    if (quotaError) throw reject(503);
    if (allowed !== true) return await analysisResponse({ status: 'rate_limited' });
    const source = jpeg.encode(photo.pixels, 85).data;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(modelTimeoutMs)]);
    const key = Deno.env.get('GEMINI_API_KEY');
    const [result, cleaned] = await Promise.all([
      analyzePhoto(source, key),
      cleanup && !draft.uploaded ? processImage(source, signal, mode === 'catalog' ? 'flat-lay' : 'segment') : null,
    ]);
    let saved;
    if (cleanup && !draft.uploaded) {
      if (result.status !== 'ready') return await analysisResponse(result);
      const preview = mode === 'catalog'
        ? await catalogPreview(photo.bytes, cleaned, {
          value: Deno.env.get('CATALOG_GENERATION_ENABLED'),
          budgetReserved: false, // Phase 5 will reserve a generation slot for this draft.
        }, cutout => catalogPhoto(source, cutout, key, signal,
          (bytes, deadline) => processImage(bytes, deadline, 'catalog')))
        : cleaned ?? photo.bytes;
      // Bind retries to the original digest, but store only the reviewed image.
      await intake('reserve');
      saved = await upload(preview);
    }
    // Discard, expiry or account closure can happen during the model call.
    const { data: recorded, error: recordError } = await server.rpc('record_photo_analysis', {
      owner_id: user.id, draft_id: draftId, labels: result.status === 'ready' ? result.labels : null,
    });
    if (recordError) throw recordError;
    if (recorded) return await analysisResponse(result, saved);
    await intake('reserve', null);
    return await readyCard() ?? reject(404);
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
