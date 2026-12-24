import { font, palette } from '../theme';
import { uuid } from 'expo';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isAnalysisOutput, type GarmentLabels, type PhotoAnalysis } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { categoryNames, colorNames, GarmentFields, subtypeNames } from './GarmentEditor';
import { DraftUnavailable, sendDraft } from './photoDraft';
import { pickPhoto } from './photoPicker';

const failed = 'Fotoğraf açılamadı. Tekrar çek veya başka bir fotoğraf seç.';
const uploadFailed = 'Taslak yüklenemedi. Tekrar dene veya başka bir fotoğraf seç.';
const analysisErrors = {
  invalid_category: 'Geçerli bir kategori bulunamadı. Tekrar dene veya başka bir fotoğraf seç.',
  needs_retake: 'Tek bir parça net görünmüyor. Daha aydınlık bir yerde yeniden çek veya tekrar dene.',
  retryable: 'Analiz tamamlanamadı. Biraz sonra tekrar dene.',
  rate_limited: 'Saatlik 20 analiz sınırına ulaştın. Daha sonra tekrar dene.',
};

function PhotoNotice({ userId }: { userId: string }) {
  const key = `kombinai.photoNotice.v4.${userId}`;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    storage.getItemAsync(key).then(value => setVisible(value !== 'seen')).catch(() => setVisible(true));
  }, [key]);

  if (!visible) return null;
  return (
    <View style={styles.notice}>
      <Text style={styles.body}>
        Analiz et seçeneğiyle fotoğrafın Google Gemini’ye gönderilir. Yapay zekâ kıyafetin adını, kategorisini, rengini ve türünü önerir.
        Yalnızca kıyafeti gösteren, yüz veya kişisel bilgi içermeyen bir fotoğraf seç.
        Kaydetmediğin fotoğraf KombinAI’da 24 saat taslak olarak saklanır. Kaydettiğin fotoğrafı yalnızca sen dolabında görebilirsin.
        Google, kötüye kullanımı önlemek için fotoğrafı ve yanıtı daha uzun süre saklayabilir.
        Hizmet koşullarına bağlı olarak Google bu verileri ürün geliştirmede kullanabilir. Yetkili çalışanlar da verileri inceleyebilir.
      </Text>
      <Pressable accessibilityRole="button" style={styles.link} onPress={() => {
        setVisible(false);
        void storage.setItemAsync(key, 'seen').catch(() => setVisible(true));
      }}>
        <Text style={styles.label}>Anladım</Text>
      </Pressable>
    </View>
  );
}

export function PhotoIntakeScreen({ account, initialUri, initialFailure, onCancel, onSaved }: {
  account: Account; initialUri?: string; initialFailure?: boolean; onCancel: () => void; onSaved: () => void;
}) {
  const [uri, setUri] = useState(initialUri);
  const draftId = useRef<string | undefined>(undefined);
  const [analysis, setAnalysis] = useState<PhotoAnalysis>();
  const labels = analysis?.status === 'ready' ? analysis.labels : undefined;
  const [edits, setEdits] = useState<GarmentLabels>();
  const corrections = edits && { ...edits, name: edits.name.trim() };
  const invalid = !!corrections && !isAnalysisOutput(corrections);
  const confirming = useRef(false);
  const [sending, setSending] = useState(false);
  const active = useRef(true);
  const [error, setError] = useState<string | undefined>(initialFailure ? failed : undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function discard() {
    const id = draftId.current;
    draftId.current = undefined;
    setAnalysis(undefined);
    setEdits(undefined);
    // Offline drafts expire even when the discard request cannot reach the server.
    if (id) void account.run(() => sendDraft(account.session, id, 'discard'), () => {}).catch(() => {});
  }

  function cancel() {
    if (sending || confirming.current) return;
    discard();
    onCancel();
  }

  function show(next: string) {
    if (!active.current) return;
    discard();
    setUri(next);
  }

  async function upload() {
    if (!uri || busy || sending) return;
    setSending(true);
    setError(undefined);
    try {
      const id = draftId.current ??= uuid.v4();
      await account.run(() => sendDraft(account.session, id, 'analyze', analysis ? undefined : uri), result => {
        if (active.current && draftId.current === id) setAnalysis(result);
      });
    } catch {
      setError(uploadFailed);
    } finally {
      setSending(false);
    }
  }

  async function confirm() {
    const id = draftId.current;
    if (!id || !labels || invalid || busy || sending || confirming.current) return;
    confirming.current = true;
    setSending(true);
    setError(undefined);
    try {
      await account.run(() => sendDraft(account.session, id, 'confirm', corrections), () => {
        if (!active.current || draftId.current !== id) return;
        draftId.current = undefined;
        onSaved();
      });
    } catch (reason) {
      if (reason instanceof DraftUnavailable) {
        draftId.current = undefined;
        setAnalysis(undefined);
        setEdits(undefined);
        setError('Taslak artık geçerli değil. Fotoğrafı yeniden analiz et veya yeni bir fotoğraf seç.');
      } else {
        setError('Kaydedilemedi. Aynı parçayı tekrar kaydetmeyi dene.');
      }
    } finally {
      confirming.current = false;
      setSending(false);
    }
  }

  async function pick(source: 'camera' | 'gallery') {
    if (busy || sending || confirming.current) return;
    setBusy(true);
    setError(undefined);
    try {
      if (source === 'gallery') {
        await pickPhoto(account, source, show);
        return;
      }
      let permission = await picker.getCameraPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) {
        permission = await picker.requestCameraPermissionsAsync();
      }
      if (!permission.granted) {
        setError(permission.canAskAgain
          ? 'Fotoğraf çekmek için kamera izni ver veya galeriden seç.'
          : 'Cihaz ayarlarından kamera iznini aç veya galeriden seç.');
        return;
      }
      if (active.current) await pickPhoto(account, source, show);
    } catch (reason) {
      setError(reason instanceof Error && 'code' in reason && reason.code === 'ERR_USER_REJECTED_PERMISSIONS'
        ? 'Cihaz ayarlarından gerekli izinleri aç veya galeriden seç.' : failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={cancel}>
      <ScrollView contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.title}>{labels ? 'Parçayı onayla' : uri ? 'Önizleme' : 'Parça ekle'}</Text>
            <Pressable accessibilityRole="button" style={styles.link} disabled={sending} onPress={cancel}>
              <Text style={styles.label}>Vazgeç</Text>
            </Pressable>
          </View>
          {uri ? (
            <Image key={uri} source={{ uri }} accessibilityLabel="Seçilen fotoğraf" resizeMode="contain"
              style={[styles.image, labels && styles.preview]} onError={() => { discard(); setUri(undefined); setError(failed); }} />
          ) : (
            <Text style={styles.body}>Tek bir kıyafeti iyi ışıkta, tamamı görünecek şekilde fotoğrafla.</Text>
          )}
          {labels && (
            <>
              {edits ? (
                <GarmentFields labels={edits} onChange={setEdits} disabled={sending || busy} />
              ) : (
                <View style={[styles.notice, styles.row]}>
                  <View style={styles.summary}>
                    <Text accessibilityRole="header" style={styles.label}>{labels.name}</Text>
                    <Text style={styles.body}>
                      {categoryNames[labels.category]} · {colorNames[labels.color] ?? labels.color} · {labels.subtype ? subtypeNames[labels.subtype] ?? labels.subtype : 'Bilinmiyor'}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" style={styles.link} disabled={sending || busy} onPress={() => setEdits(labels)}>
                    <Text style={styles.label}>Düzelt</Text>
                  </Pressable>
                </View>
              )}
              {invalid && !!edits?.name.trim() && (
                <Text accessibilityRole="alert" style={styles.error}>Harfle başlayan, en fazla 60 karakterlik sade bir ad gir.</Text>
              )}
              {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <Pressable accessibilityRole="button" disabled={busy || sending || invalid} onPress={() => void confirm()}
                style={[styles.button, styles.primary, (busy || sending || invalid) && styles.disabled]}>
                <Text style={[styles.label, styles.white]}>{sending ? 'Kaydediliyor…' : 'Dolaba kaydet'}</Text>
              </Pressable>
            </>
          )}
          <Text style={styles.caption}>{analysis ? 'Taslak ilk yüklemeden itibaren 24 saat geçerli.' :
            'Analiz için gönderdiğin fotoğraf KombinAI’da 24 saat boyunca özel taslak olarak saklanır.'}</Text>
          {!labels && <PhotoNotice userId={account.session.userId} />}
          {!labels && error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {!error && !sending && analysis && analysis.status !== 'ready' && (
            <Text accessibilityRole="alert" style={styles.error}>{analysisErrors[analysis.status]}</Text>
          )}
          {uri && !labels && (
            <Pressable accessibilityRole="button" disabled={busy || sending} onPress={() => void upload()}
              style={styles.button}>
              <Text style={styles.label}>{sending ? 'Analiz ediliyor…' : analysis || error === uploadFailed ? 'Tekrar dene' : 'Analiz et'}</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" disabled={busy || sending} onPress={() => void pick('camera')}
            style={[styles.button, !labels && styles.primary, busy && styles.disabled]}>
            <Text style={[styles.label, !labels && styles.white]}>{uri ? 'Yeniden çek' : 'Fotoğraf çek'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy || sending} onPress={() => void pick('gallery')}
            style={[styles.button, busy && styles.disabled]}>
            <Text style={styles.label}>Galeriden seç</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: 'center', paddingVertical: 52, paddingHorizontal: 16, backgroundColor: palette.surface },
  content: { width: '100%', maxWidth: 480, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 32, fontFamily: font.display, color: palette.ink },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 24, color: palette.ink },
  caption: { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: palette.muted },
  notice: { backgroundColor: palette.white, borderColor: palette.container, borderWidth: 1, borderRadius: 16, padding: 16, paddingBottom: 4 },
  image: { width: '100%', aspectRatio: 1, backgroundColor: palette.low, borderRadius: 16 },
  preview: { aspectRatio: 1.35 },
  summary: { flex: 1, gap: 6, paddingBottom: 12 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    borderWidth: 1, borderColor: palette.primary, backgroundColor: palette.white },
  label: { fontSize: 16, fontFamily: font.label, color: palette.primary },
  primary: { backgroundColor: palette.primary },
  white: { color: palette.white },
  disabled: { opacity: 0.55 },
  error: { fontSize: 15, color: palette.error },
});
