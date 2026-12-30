import { font, palette } from '../theme';
import { uuid } from 'expo';
import * as picker from 'expo-image-picker';
import * as storage from 'expo-secure-store';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isAnalysisOutput, type GarmentLabels } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { categoryNames, colorNames, featureSummary, GarmentFields, subtypeNames } from './GarmentEditor';
import { type DraftAnalysis, DraftUnavailable, sendDraft } from './photoDraft';
import { pickPhoto, prepareCapture } from './photoPicker';
import type { CaptureMode } from './captureGuide';
import { StudioCamera } from './StudioCamera';

const failed = 'Fotoğraf açılamadı. Tekrar çek veya başka bir fotoğraf seç.';
const uploadFailed = 'Taslak yüklenemedi. Tekrar dene veya başka bir fotoğraf seç.';
const analysisErrors = {
  invalid_category: 'Geçerli bir kategori bulunamadı. Tekrar dene veya başka bir fotoğraf seç.',
  needs_retake: 'Tek bir parça net görünmüyor. Daha aydınlık bir yerde yeniden çek veya tekrar dene.',
  retryable: 'Analiz tamamlanamadı. Biraz sonra tekrar dene.',
  rate_limited: 'Saatlik 20 analiz sınırına ulaştın. Daha sonra tekrar dene.',
};

function PhotoNotice({ userId }: { userId: string }) {
  const key = `kombinai.photoNotice.v6.${userId}`;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    storage.getItemAsync(key).then(value => setVisible(value !== 'seen')).catch(() => setVisible(true));
  }, [key]);

  if (!visible) return null;
  return (
    <View style={styles.notice}>
      <Text style={styles.body}>
        Analiz et seçeneğiyle fotoğrafın Google Gemini’ye gönderilir. Yapay zekâ kıyafetin adını, kategorisini, rengini ve türünü önerir.
        KombinAI arka planı kaldırır. Gemini, temizlenmiş fotoğraftan bir ürün görseli oluşturur ve orijinalle karşılaştırır.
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

type IntakeProps = {
  onMulti?: () => void;
  account: Account; initialUri?: string; initialFailure?: boolean; onCancel: () => void; onSaved: () => void;
};

export function PhotoIntakeScreen(props: IntakeProps) {
  const { userId, expiresAt } = props.account.session;
  return <Intake key={userId + '.' + expiresAt} {...props} />;
}

function Intake({ account, initialUri, initialFailure, onCancel, onSaved, onMulti }: IntakeProps) {
  const [original, setOriginal] = useState(initialUri);
  const [mode, setMode] = useState<CaptureMode>();
  const analyzing = useRef(false);
  const draftId = useRef<string | undefined>(undefined);
  const [uploadInterrupted, setUploadInterrupted] = useState(false);
  const [analysis, setAnalysis] = useState<DraftAnalysis>();
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const waitingForPreview = !!analysis?.preview && !previewLoaded;
  const uri = analysis?.preview ?? original;
  const labels = analysis?.status === 'ready' ? analysis.labels : undefined;
  const summary = featureSummary(labels?.features);
  const [edits, setEdits] = useState<GarmentLabels>();
  const corrections = edits && { ...edits, name: edits.name.trim() };
  const invalid = !!corrections && !isAnalysisOutput(corrections);
  const confirming = useRef(false);
  const [sending, setSending] = useState(false);
  const active = useRef(true);
  const [error, setError] = useState<string | undefined>(initialFailure ? failed : undefined);
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState<'closed' | 'studio' | 'system'>('closed');
  const [denied, setDenied] = useState(false);
  const settings = useRef(false);
  const closeCamera = useCallback(() => setCamera('closed'), []);
  const fallback = useCallback(() => setCamera('system'), []);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function discard() {
    const id = draftId.current;
    draftId.current = undefined;
    setUploadInterrupted(false);
    setAnalysis(undefined);
    setEdits(undefined);
    // Offline drafts expire even when the discard request cannot reach the server.
    if (id) void account.run(() => sendDraft(account.session, id, 'discard'), () => {}).catch(() => {});
  }

  function cancel() {
    if (sending || analyzing.current || confirming.current) return;
    discard();
    onCancel();
  }

  function show(next?: string, captureMode?: CaptureMode) {
    if (!active.current) return;
    discard();
    setOriginal(next);
    setMode(captureMode);
  }

  async function upload() {
    if (!original || busy || sending || analyzing.current) return;
    analyzing.current = true;
    setSending(true);
    setError(undefined);
    try {
      const id = draftId.current ??= uuid.v4();
      await account.run(() => sendDraft(account.session, id, 'analyze', original, mode), result => {
        if (active.current && draftId.current === id) {
          setUploadInterrupted(false);
          setPreviewLoaded(false);
          setAnalysis(result);
        }
      });
    } catch {
      setUploadInterrupted(true);
      setError(uploadFailed);
    } finally {
      analyzing.current = false;
      setSending(false);
    }
  }

  async function confirm() {
    const id = draftId.current;
    if (!id || !labels || waitingForPreview || invalid || busy || sending || confirming.current) return;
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

  async function pick(source: 'camera' | 'gallery' | 'system', request = true) {
    if (busy || sending || confirming.current) return;
    settings.current = false;
    setDenied(false);
    setBusy(true);
    setError(undefined);
    try {
      if (source !== 'camera') {
        await pickPhoto(account, source === 'gallery' ? source : 'camera', show);
        return;
      }
      let permission = await picker.getCameraPermissionsAsync();
      if (!permission.granted && permission.canAskAgain && request && active.current) {
        permission = await picker.requestCameraPermissionsAsync();
      }
      if (!permission.granted) {
        setDenied(true);
        setError(permission.canAskAgain
          ? 'Fotoğraf çekmek için kamera izni ver veya galeriden seç.'
          : 'Cihaz ayarlarından kamera iznini aç veya galeriden seç.');
        return;
      }
      if (active.current && AppState.currentState !== 'background') {
        if (process.env.EXPO_PUBLIC_STUDIO_CAMERA === 'false') await pickPhoto(account, source, show);
        else setCamera('studio');
      }
    } catch (reason) {
      const rejected = reason instanceof Error && 'code' in reason && reason.code === 'ERR_USER_REJECTED_PERMISSIONS';
      setDenied(rejected);
      setError(rejected
        ? 'Cihaz ayarlarından gerekli izinleri aç veya galeriden seç.' : failed);
    } finally {
      setBusy(false);
    }
  }

  const resume = useEffectEvent(() => {
    if (settings.current) void pick('camera', false);
  });
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') resume();
    });
    return () => subscription.remove();
  }, []);

  const openSystem = useEffectEvent(() => void pick('system'));
  useEffect(() => {
    // Wait for the native preview to unmount before launching the picker.
    if (camera === 'system') queueMicrotask(() => {
      if (active.current && AppState.currentState !== 'background') openSystem();
    });
  }, [camera]);

  if (camera === 'studio') return (
    <Modal onRequestClose={closeCamera}>
      <StudioCamera onCancel={closeCamera} onUnavailable={fallback} onCapture={(raw, captureMode) => {
        closeCamera();
        setBusy(true);
        void prepareCapture(account, raw, uri => show(uri, captureMode)).catch(() => setError(failed)).finally(() => setBusy(false));
      }} />
    </Modal>
  );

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
              style={[styles.image, labels && styles.preview]}
              onLoad={() => { if (analysis?.preview) setPreviewLoaded(true); }}
              onError={() => {
                if (confirming.current) return;
                show(analysis?.preview ? original : undefined, mode);
                setError(failed);
              }} />
          ) : (
            <Text style={styles.body}>Tek bir kıyafeti iyi ışıkta, tamamı görünecek şekilde fotoğrafla.</Text>
          )}
          {uri && !labels && (
            <Text style={styles.caption}>Analiz et ile arka planı kaldırıp kıyafetin özelliklerini buluruz. Gemini aynı parçayı mağaza fotoğrafı gibi düzenlemeyi dener.</Text>
          )}
          {labels && analysis?.preview && (
            <Text style={styles.caption}>Görsel yapay zekâyla düzenlenmiş olabilir. Kaydetmeden önce rengi, kesimi ve desenleri kontrol et.</Text>
          )}
          {labels && !analysis?.preview && (
            <Text accessibilityRole="alert" style={styles.caption}>
              Orijinal fotoğraf kullanılacak. Kıyafetin eksik veya gizli kalan bir kısmı varsa yeniden çekebilirsin.
            </Text>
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
                    {!!summary && <Text style={styles.body}>{summary}</Text>}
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
              <Pressable accessibilityRole="button" disabled={busy || sending || invalid || waitingForPreview} onPress={() => void confirm()}
                style={[styles.button, styles.primary, (busy || sending || invalid || waitingForPreview) && styles.disabled]}>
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
              style={[styles.button, styles.primary]}>
              <Text style={[styles.label, styles.white]}>{sending ? 'Analiz ediliyor…' : analysis || uploadInterrupted ? 'Tekrar dene' : 'Analiz et'}</Text>
            </Pressable>
          )}
          {denied && (
            <Pressable accessibilityRole="button" style={styles.button} disabled={busy || sending} onPress={() => {
              settings.current = true;
              void Linking.openSettings().catch(() => {
                settings.current = false;
                setError('Ayarlar açılamadı. Cihaz ayarlarından kamera iznini aç veya galeriden seç.');
              });
            }}>
              <Text style={styles.label}>Ayarları aç</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" disabled={busy || sending} onPress={() => void pick('camera')}
            style={[styles.button, !labels && !uri && styles.primary, busy && styles.disabled]}>
            <Text style={[styles.label, !labels && !uri && styles.white]}>{uri ? 'Yeniden çek' : 'Fotoğraf çek'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy || sending} onPress={() => void pick('gallery')}
            style={[styles.button, busy && styles.disabled]}>
            <Text style={styles.label}>Galeriden seç</Text>
          </Pressable>
          {!uri && onMulti && (
            <Pressable accessibilityRole="button" disabled={busy || sending} onPress={onMulti} style={styles.button}>
              <Text style={styles.label}>Tek kareden birden fazla parça ekle</Text>
            </Pressable>
          )}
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
  preview: { width: '70%', aspectRatio: 3 / 4, alignSelf: 'center' },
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

export { styles as photoStyles };
