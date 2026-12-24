const { networkInterfaces } = require('node:os');
const { spawnSync } = require('node:child_process');

const adapter = process.argv[2] || 'Wi-Fi';
const ip = networkInterfaces()[adapter]?.find(
  ({ family, internal, address }) => family === 'IPv4' && !internal && !address.startsWith('169.254.'),
)?.address;

if (!ip) {
  console.error(`${adapter} için IPv4 adresi bulunamadı. Bağlantıyı veya ağ bağdaştırıcısının adını kontrol edin.`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  require.resolve('expo/bin/cli'), 'start', '--go', '--lan', '--port', '8083',
], {
  stdio: 'inherit',
  env: {
    ...process.env,
    REACT_NATIVE_PACKAGER_HOSTNAME: ip,
    EXPO_PUBLIC_SUPABASE_URL: `http://${ip}:54321`,
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
