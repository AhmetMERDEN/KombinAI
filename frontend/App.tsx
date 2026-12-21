import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { type Session, submitOtp } from './auth';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => setSession(null), session.expiresAt - Date.now());
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= session.expiresAt) setSession(null);
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [session]);

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <View style={styles.content}>
        <Text style={styles.brand}>KombinAI</Text>
        {session ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>Dolabım</Text>
            <Text style={styles.description}>Dolabında henüz parça yok.</Text>
          </>
        ) : <Login onLogin={setSession} />}
      </View>
    </ScrollView>
  );
}

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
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
        onLogin(session);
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
          placeholderTextColor="#747971"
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
    backgroundColor: '#F7F5EF', paddingVertical: 64, paddingHorizontal: 16,
  },
  content: { width: '100%', maxWidth: 440, alignItems: 'center', gap: 16 },
  brand: { color: '#344E41', fontSize: 18, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#20241F', fontSize: 38, fontFamily: 'serif', textAlign: 'center' },
  description: { color: '#344E41', fontSize: 17, lineHeight: 25, textAlign: 'center' },
  card: {
    width: '100%', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DEDFD7',
    padding: 20, borderRadius: 16, gap: 12, marginTop: 8,
  },
  label: { fontSize: 16, fontWeight: '600', color: '#344E41' },
  input: {
    borderWidth: 1, borderColor: '#949E94', borderRadius: 10,
    padding: 14, minHeight: 52, fontSize: 17, color: '#20241F',
  },
  code: { textAlign: 'center', letterSpacing: 6, fontSize: 23 },
  error: { color: '#9F3023', fontSize: 15 },
  button: { backgroundColor: '#344E41', padding: 16, borderRadius: 10, alignItems: 'center' },
  action: { color: '#FFFFFF', fontWeight: '700', fontSize: 17 },
  disabled: { opacity: 0.65 },
  secondary: { borderWidth: 1, borderColor: '#344E41', borderRadius: 10, padding: 14, alignItems: 'center' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
