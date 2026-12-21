import { writeFileSync } from 'node:fs';
import { localPublishableKey } from './local-key.mjs';

const host = process.argv.includes('--android') ? '10.0.2.2' : '127.0.0.1';
const target = new URL('../../frontend/.env.local', import.meta.url);
const contents = `EXPO_PUBLIC_SUPABASE_URL=http://${host}:54321
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${localPublishableKey()}
`;

try {
  writeFileSync(target, contents, { flag: 'wx' });
  console.log('frontend/.env.local oluşturuldu.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('frontend/.env.local zaten var. Mevcut ayarlar korundu.');
}
