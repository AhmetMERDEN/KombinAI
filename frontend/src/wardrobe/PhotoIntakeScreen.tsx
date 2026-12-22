import { uuid } from 'expo';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { PhotoAnalysis } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { categoryNames, colorNames, subtypeNames } from './GarmentEditor';
import { sendDraft } from './photoDraft';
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
  const key = `kombinai.photoNotice.v2.${userId}`;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    storage.getItemAsync(key).then(value => setVisible(value !== 'seen')).catch(() => setVisible(true));
  }, [key]);

  if (!visible) return null;
  return (
    <View style={styles.notice}>
      <Text style={styles.body}>
        Analiz et seçeneğiyle fotoğrafın OpenAI’a gönderilir. Yapay zekâ kıyafetin adını, kategorisini, rengini ve türünü önerir.
        Kaydetmediğin fotoğraf 24 saat taslak olarak saklanır. Kaydettiğin fotoğrafı yalnızca sen dolabında görebilirsin.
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

export function PhotoIntakeScreen({ account, initialUri, initialFailure, onCancel }: {
  account: Account; initialUri?: string; initialFailure?: boolean; onCancel: () => void;
}) {
  const [uri, setUri] = useState(initialUri);
  const draftId = useRef<string | undefined>(undefined);
  const [analysis, setAnalysis] = useState<PhotoAnalysis>();
  const labels = analysis?.status === 'ready' ? analysis.labels : undefined;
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
    // Offline drafts expire even when the discard request cannot reach the server.
    if (id) void account.run(() => sendDraft(account.session, id, 'discard'), () => {}).catch(() => {});
  }

  function cancel() {
    if (sending) return;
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

  async function pick(source: 'camera' | 'gallery') {
    if (busy) return;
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
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.content}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.title}>{uri ? 'Önizleme' : 'Parça ekle'}</Text>
            <Pressable accessibilityRole="button" style={styles.link} disabled={sending} onPress={cancel}>
              <Text style={styles.label}>Vazgeç</Text>
            </Pressable>
          </View>
          {uri ? (
            <Image key={uri} source={{ uri }} accessibilityLabel="Seçilen fotoğraf" resizeMode="contain"
              style={styles.image} onError={() => { discard(); setUri(undefined); setError(failed); }} />
          ) : (
            <Text style={styles.body}>Tek bir kıyafeti iyi ışıkta, tamamı görünecek şekilde fotoğrafla.</Text>
          )}
          {labels && (
            <View style={styles.notice}>
              <Text accessibilityRole="header" style={styles.label}>{labels.name}</Text>
              <Text style={styles.body}>
                {categoryNames[labels.category]} · {colorNames[labels.color]} · {labels.subtype ? subtypeNames[labels.subtype] : 'Bilinmiyor'}
              </Text>
            </View>
          )}
          <Text style={styles.caption}>{analysis ? 'Taslak ilk yüklemeden itibaren 24 saat geçerli.' :
            'Analiz için gönderdiğin fotoğraf 24 saat boyunca özel taslak olarak saklanır.'}</Text>
          <PhotoNotice userId={account.session.userId} />
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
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
            style={[styles.button, styles.primary, busy && styles.disabled]}>
            <Text style={[styles.label, styles.white]}>{uri ? 'Yeniden çek' : 'Fotoğraf çek'}</Text>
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
  page: { flexGrow: 1, alignItems: 'center', paddingVertical: 52, paddingHorizontal: 16, backgroundColor: '#F7F5EF' },
  content: { width: '100%', maxWidth: 480, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 32, fontFamily: 'serif', color: '#20241F' },
  body: { fontSize: 16, lineHeight: 24, color: '#20241F' },
  caption: { fontSize: 15, lineHeight: 21, color: '#58665C' },
  notice: { backgroundColor: '#FFFFFF', borderColor: '#DEDFD7', borderWidth: 1, borderRadius: 16, padding: 16, paddingBottom: 4 },
  image: { width: '100%', aspectRatio: 1, backgroundColor: '#EFEFE9', borderRadius: 16 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    borderWidth: 1, borderColor: '#344E41', backgroundColor: '#FFFFFF' },
  label: { fontSize: 16, fontWeight: '600', color: '#344E41' },
  primary: { backgroundColor: '#344E41' },
  white: { color: '#FFFFFF' },
  disabled: { opacity: 0.55 },
  error: { fontSize: 15, color: '#9F3023' },
});
