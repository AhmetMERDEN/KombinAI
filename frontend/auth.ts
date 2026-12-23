import { key, url } from './supabaseConfig';

export type Session = {
  userId: string;
  accessToken: string;
  expiresAt: number;
};

export async function requestAccountDeletion(session: Session) {
  if (!url || !key || !session.accessToken || Date.now() >= session.expiresAt) throw new Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/delete-account`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${session.accessToken}` },
      signal: controller.signal,
    });
    if (response.status !== 202) throw new Error();
  } finally {
    clearTimeout(timeout);
  }
}

export async function submitOtp(email: string, token?: string): Promise<Session | null> {
  if (!url || !key) throw new Error('Giriş ayarları eksik. Supabase bağlantısını kontrol et.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response;
  let data;
  try {
    response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/${token ? 'verify' : 'otp'}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(token ? { email, type: 'email', token } : { email, create_user: true }),
      signal: controller.signal,
    });
    data = await response.json();
  } catch {
    throw new Error('Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 429) throw new Error('Çok fazla deneme yaptın. Biraz bekleyip tekrar dene.');
  if (!response.ok) {
    if (token && (data?.error_code === 'otp_expired' || response.status === 403)) {
      throw new Error('Kod geçersiz veya süresi dolmuş. Tekrar dene veya yeni kod iste.');
    }
    throw new Error(token ? 'Kod doğrulanamadı. Tekrar dene.' : 'Kod gönderilemedi. Adresi kontrol edip tekrar dene.');
  }
  if (!token) return null;
  if (typeof data?.access_token !== 'string' || !data.access_token ||
      typeof data.user?.id !== 'string' || !data.user.id ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
    throw new Error('Oturum açılamadı. Yeni kod iste.');
  }
  return {
    userId: data.user.id,
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}
