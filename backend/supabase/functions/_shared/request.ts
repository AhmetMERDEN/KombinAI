import { createClient } from 'npm:@supabase/supabase-js@2.49.8';

export function reject(status: number) {
  return new Response(null, { status });
}

export async function authenticate(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw reject(401);
  const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await server.auth.getUser(token);
  if (error || !user) throw reject(401);
  return { server, user };
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const bytes = await readBody(request, maxBytes);
  if (!bytes) return undefined;
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw reject(415);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw reject(400);
  }
}

export async function readBody(request: Request, maxBytes: number) {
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
