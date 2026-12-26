import { execFileSync } from 'node:child_process';

function localStatus() {
  const status = execFileSync(process.execPath, [
    'node_modules/supabase/dist/supabase.js', 'status', '-o', 'json',
  ], { encoding: 'utf8', cwd: new URL('../', import.meta.url) });
  return JSON.parse(status);
}

export function localPublishableKey() {
  const key = localStatus().PUBLISHABLE_KEY;
  if (!/^sb_publishable_[\w-]+$/.test(key)) {
    throw new Error('Yerel Supabase yayımlanabilir anahtarı bulunamadı.');
  }
  return key;
}

export function localServiceRoleKey() {
  const key = localStatus().SERVICE_ROLE_KEY;
  if (!key) throw new Error('Yerel service_role anahtarı bulunamadı.');
  return key;
}

export function localSecretKey() {
  const key = localStatus().SECRET_KEY;
  if (!/^sb_secret_[\w-]+$/.test(key)) {
    throw new Error('Yerel Supabase sunucu anahtarı bulunamadı.');
  }
  return key;
}
