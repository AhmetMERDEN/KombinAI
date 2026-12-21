import { execFileSync } from 'node:child_process';

export function localPublishableKey() {
  const status = execFileSync(process.execPath, [
    'node_modules/supabase/dist/supabase.js', 'status', '-o', 'json',
  ], { encoding: 'utf8' });
  const key = JSON.parse(status).PUBLISHABLE_KEY;
  if (!/^sb_publishable_[\w-]+$/.test(key)) {
    throw new Error('Yerel Supabase yayımlanabilir anahtarı bulunamadı.');
  }
  return key;
}
