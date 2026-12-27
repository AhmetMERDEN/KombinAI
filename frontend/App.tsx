import { font, palette } from './src/theme';
import { PlayfairDisplay_600SemiBold } from '@expo-google-fonts/playfair-display/600SemiBold';
import { Raleway_400Regular } from '@expo-google-fonts/raleway/400Regular';
import { Raleway_600SemiBold } from '@expo-google-fonts/raleway/600SemiBold';
import { useFonts } from 'expo-font';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { type Session, submitOtp } from './auth';
import { Account, clearSession, restoreSession, saveSession } from './session';
import { WardrobeScreen } from './src/wardrobe/WardrobeScreen';
import { clearInterruptedPhotos } from './src/wardrobe/photoPicker';

export default function App() {
  const [loaded, fontError] = useFonts({ PlayfairDisplay_600SemiBold, Raleway_400Regular, Raleway_600SemiBold });
  const [account, setAccount] = useState<Account | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'clearing' | 'error'>('loading');
  const current = useRef<Account | null>(null);

  function open(session: Session) {
    current.current = new Account(session);
    setAccount(current.current);
  }

  useEffect(() => {
    let active = true;
    Promise.all([restoreSession(), clearInterruptedPhotos()]).then(([session]) => {
      if (!active) return;
      if (session) open(session);
      setStatus('ready');
    }).catch(() => {
      if (active) setStatus('error');
    });
    return () => {
      active = false;
      current.current?.close();
      current.current = null;
    };
  }, []);

  async function login(session: Session) {
    try {
      await saveSession(session);
    } catch {
      throw new Error('Oturum güvenle kaydedilemedi. Yeni kod iste.');
    }
    open(session);
  }

  async function logout(owner: Account | null) {
    if (owner !== current.current) return;
    owner?.close();
    current.current = null;
    setAccount(null);
    setStatus('clearing');
    try {
      await clearSession();
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  useEffect(() => {
    if (!account) return;
    const { expiresAt } = account.session;
    const timer = setTimeout(() => void logout(account), expiresAt - Date.now());
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= expiresAt) void logout(account);
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [account]);

  if (!loaded && !fontError) return null;
  if (status === 'ready' && account) {
    return <WardrobeScreen key={account.session.userId} account={account} onLogout={() => void logout(account)} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <View style={styles.content}>
        <Text style={styles.brand}>KombinAI</Text>
        {status === 'error' ? (
          <>
            <Text accessibilityRole="alert" style={styles.error}>Oturum deposuna erişilemedi. Çıkışı tamamlamak için tekrar dene.</Text>
            <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => void logout(null)}>
              <Text style={styles.label}>Tekrar dene</Text>
            </Pressable>
          </>
        ) : status !== 'ready' ? (
          <Text style={styles.description}>Lütfen bekle…</Text>
        ) : <Login onLogin={login} />}
      </View>
    </ScrollView>
  );
}

function Login({ onLogin }: { onLogin: (session: Session) => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(verify: boolean) {
    if (pending.current) return;
    const address = email.trim().toLowerCase();
    setNotice('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Geçerli bir e-posta adresi gir.');
      return;
    }
    if (verify && !/^\d{6}$/.test(code)) {
      setError('Altı haneli doğrulama kodunu gir.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const session = await submitOtp(address, verify ? code : undefined);
      if (session) {
        await onLogin(session);
      } else {
        setEmail(address);
        setCode('');
        setSent(true);
        if (sent) setNotice('Yeni kod gönderildi. Son e-postadaki kodu kullan.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız. Tekrar dene.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const label = sent ? 'Doğrulama kodu' : 'E-posta adresi';
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {sent ? 'Kodunu gir' : 'Bugün ne giysem?'}
      </Text>
      <Text style={styles.description}>
        {sent ? `${email} adresine gönderdiğimiz 6 haneli kodu gir. Kod 10 dakika geçerli.`
          : 'Giriş yapmak veya hesap oluşturmak için e-posta adresini gir.'}
      </Text>
      <View style={styles.card}>
        <Text style={styles.label}>{label}</Text>
        <TextInput
          key={label}
          accessibilityLabel={label}
          style={[styles.input, sent && styles.code]}
          placeholder={sent ? '000000' : 'adın@ornek.com'}
          placeholderTextColor={palette.outline}
          value={sent ? code : email}
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={sent ? 'one-time-code' : 'email'}
          keyboardType={sent ? 'number-pad' : 'email-address'}
          maxLength={sent ? 6 : 254}
          onChangeText={value => {
            setError('');
            if (sent) setCode(value.replace(/\D/g, ''));
            else setEmail(value);
          }}
          onSubmitEditing={() => void submit(sent)}
        />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={styles.description}>{notice}</Text>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void submit(sent)}
          style={[styles.button, busy && styles.disabled]}>
          <Text style={styles.action}>{busy ? 'Lütfen bekle…' : sent ? 'Doğrula' : 'Kod gönder'}</Text>
        </Pressable>
        {sent && (
          <>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.secondary}
              onPress={() => void submit(false)}>
              <Text style={styles.label}>Yeni kod iste</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.link}
              onPress={() => {
                setSent(false);
                setCode('');
                setError('');
                setNotice('');
              }}>
              <Text style={styles.label}>E-postayı değiştir</Text>
            </Pressable>
          </>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: palette.surface, paddingVertical: 64, paddingHorizontal: 16,
  },
  content: { width: '100%', maxWidth: 440, alignItems: 'center', gap: 16 },
  brand: { color: palette.primary, fontSize: 22, fontFamily: font.display },
  title: { color: palette.ink, fontSize: 38, fontFamily: font.display, textAlign: 'center' },
  description: { fontFamily: font.body, color: palette.primary, fontSize: 17, lineHeight: 25, textAlign: 'center' },
  card: {
    width: '100%', backgroundColor: palette.white, borderWidth: 1, borderColor: palette.container,
    padding: 20, borderRadius: 16, gap: 12, marginTop: 8,
  },
  label: { fontSize: 16, fontFamily: font.label, color: palette.primary },
  input: {
    borderWidth: 1, borderColor: palette.outline, borderRadius: 10,
    padding: 14, minHeight: 52, fontSize: 17, color: palette.ink,
  },
  code: { textAlign: 'center', letterSpacing: 6, fontSize: 23 },
  error: { color: palette.error, fontSize: 15 },
  button: { backgroundColor: palette.primary, padding: 16, borderRadius: 10, alignItems: 'center' },
  action: { color: palette.white, fontFamily: font.label, fontSize: 17 },
  disabled: { opacity: 0.65 },
  secondary: { borderWidth: 1, borderColor: palette.primary, borderRadius: 10, padding: 14, alignItems: 'center' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
