import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { requestAccountDeletion } from '../../auth';
import type { Account } from '../../session';

type Props = { account: Account; onClose: () => void; onLogout: () => void };

export function AccountScreen({ account, onClose, onLogout }: Props) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await account.run(() => requestAccountDeletion(account.session), onLogout);
    } catch {
      pending.current = false;
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>{confirm ? 'Hesabın silinsin mi?' : 'Hesap'}</Text>
      {confirm ? (
        <>
          <Text style={styles.body}>
            Tüm cihazlarda dolabına erişim hemen kapanacak. Hesabın, fotoğrafların, parçaların ve favorilerin
            kalıcı olarak silinecek. Bu işlemi geri alamazsın.
          </Text>
          {failed && <Text accessibilityRole="alert" style={styles.danger}>Silme isteği doğrulanamadı. Tekrar dene.</Text>}
          <Pressable accessibilityRole="button" disabled={busy} style={styles.button}
            onPress={() => { setConfirm(false); setFailed(false); }}>
            <Text style={styles.label}>Vazgeç</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.button, styles.submit]} onPress={submit}>
            <Text style={styles.white}>{busy ? 'Gönderiliyor…' : 'Silmeyi onayla'}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Pressable accessibilityRole="button" style={styles.button} onPress={onClose}>
            <Text style={styles.label}>Dolaba dön</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={onLogout}>
            <Text style={styles.label}>Çıkış yap</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => setConfirm(true)}>
            <Text style={styles.danger}>Hesabımı sil</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7F5EF' },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 64, gap: 16 },
  title: { color: '#20241F', fontSize: 34, fontFamily: 'serif' },
  body: { color: '#344E41', fontSize: 17, lineHeight: 25 },
  button: { minHeight: 52, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' },
  label: { color: '#344E41', fontSize: 16, fontWeight: '600' },
  danger: { color: '#9F3023', fontSize: 16, fontWeight: '600' },
  submit: { backgroundColor: '#9F3023' },
  white: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
