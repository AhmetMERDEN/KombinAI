import { authenticate, readJson, reject } from '../_shared/request.ts';
import { isRankingRequest, rankOutfits } from './ranking.ts';

Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return reject(405);
    const { server, user } = await authenticate(request);
    const input = await readJson(request, 16 * 1024);
    if (!isRankingRequest(input)) return reject(400);

    const { version, candidates } = input;
    const { data, error } = await server.rpc('take_outfit_ranking', {
      owner_id: user.id, expected_version: version,
      garment_ids: [...new Set(candidates.flatMap(candidate => candidate.garmentIds))],
    });
    if (error) throw error;
    if (!data) return reject(409);
    const headers = { 'Cache-Control': 'no-store' };
    if (data.status === 'rate_limited') return Response.json({ status: 'rate_limited' }, { headers });
    if (data.status !== 'ready' || !Array.isArray(data.garments)) return reject(503);

    const ranking = await rankOutfits(candidates, data.garments, Deno.env.get('GEMINI_API_KEY'), fetch,
      input.context, input.rankingVersion === 2 ? input : undefined);
    if (ranking.status === 'invalid') return reject(400);

    // An edit, deletion or account closure also invalidates a pending fallback.
    const { data: current, error: checkError } = await server.from('accounts').select('id')
      .eq('id', user.id).eq('status', 'active').eq('wardrobe_version', version).maybeSingle();
    if (checkError) throw checkError;
    if (!current) return reject(409);
    return Response.json(ranking, { headers });
  } catch (error) {
    return error instanceof Response ? error : reject(503);
  }
});
