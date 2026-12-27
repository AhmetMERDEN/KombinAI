import { font, palette } from '../theme';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { requestAccountDeletion } from '../../auth';
import type { Account } from '../../session';

import { styleNames, type Style, type useStyle } from './style';

type Props = { preference: ReturnType<typeof useStyle>; account: Account; onClose: () => void; onLogout: () => void };

export function AccountScreen({ preference, account, onClose, onLogout }: Props) {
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
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.heading}>Stil tercihi</Text>
            <Text style={styles.hint}>Etkinliğe eşit derecede uyan kombinlerde seçtiğin stil öne çıkar.</Text>
            <View style={styles.options}>
              {([...Object.keys(styleNames), null] as (Style | null)[]).map(value => {
                const selected = !preference.loading && preference.style === value;
                return (
                  <Pressable key={value ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                    disabled={preference.loading || preference.saving} onPress={() => preference.save(value)}
                    style={[styles.option, selected && styles.selected]}>
                    <Text style={selected ? styles.white : styles.label}>{value ? styleNames[value] : 'Tercih yok'}</Text>
                  </Pressable>
                );
              })}
            </View>
            {preference.loading && <Text style={styles.hint}>Stil yükleniyor…</Text>}
            {preference.saving && <Text accessibilityLiveRegion="polite" style={styles.hint}>Kaydediliyor…</Text>}
            {!!preference.error && <Text accessibilityRole="alert" style={styles.danger}>{preference.error}</Text>}
            <Pressable accessibilityRole="button" disabled={preference.saving} onPress={preference.refresh}
              style={styles.refresh}>
              <Text style={styles.label}>Stili yenile</Text>
            </Pressable>
          </View>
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
  page: { flex: 1, backgroundColor: palette.surface },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 64, gap: 16 },
  title: { color: palette.ink, fontSize: 34, fontFamily: font.display },
  card: { padding: 16, gap: 12, borderRadius: 16, backgroundColor: palette.white },
  heading: { fontFamily: font.label, fontSize: 20, color: palette.ink },
  hint: { fontFamily: font.body, fontSize: 15, lineHeight: 22, color: palette.muted },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexBasis: '45%', flexGrow: 1, minHeight: 48, borderRadius: 12, justifyContent: 'center',
    alignItems: 'center', backgroundColor: palette.container },
  selected: { backgroundColor: palette.primary },
  refresh: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  body: { fontFamily: font.body, color: palette.primary, fontSize: 17, lineHeight: 25 },
  button: { minHeight: 52, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.white },
  label: { color: palette.primary, fontSize: 16, fontFamily: font.label },
  danger: { color: palette.error, fontSize: 16, fontFamily: font.label },
  submit: { backgroundColor: palette.error },
  white: { color: palette.white, fontSize: 16, fontFamily: font.label },
});
