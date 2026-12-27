import { useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { isAnalysisOutput } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { palette } from '../theme';
import { type CropDraft, detectItems, newDraft, prepareCrop, requestCleanPhoto } from './cropDraft';
import { GarmentFields } from './GarmentEditor';
import { sendDraft, DraftUnavailable } from './photoDraft';
import { photoStyles as styles } from './PhotoIntakeScreen';
import { pickPhoto } from './photoPicker';
import type { Region } from './preparePhoto';

type Props = { account: Account; onSingle: (uri: string) => void; onClose: () => void };
const closed = (draft: CropDraft) => draft.status === 'saved' || draft.status === 'skipped';

function useOperation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch {
      setError('İşlem tamamlanamadı. Tekrar dene.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, error, setError, run };
}

export function MultiPhotoScreen({ account, onSingle, onClose }: Props) {
  const [source, setSource] = useState('');
  const [ratio, setRatio] = useState(1);
  const [cards, setCards] = useState<CropDraft[]>([]);
  const [index, setIndex] = useState(0);
  const [editing, setEditing] = useState(true);
  const [empty, setEmpty] = useState(false);
  const { busy, error, setError, run } = useOperation();
  const card = cards[index];
  const session = account.session;
  const done = cards.length > 0 && cards.every(closed);

  function replace(next: CropDraft) {
    const updated = cards.map((item, i) => i === index ? next : item);
    setCards(updated);
    if (closed(next)) {
      const open = updated.findIndex(item => !closed(item));
      if (open >= 0) setIndex(open);
    }
  }

  function discard(item: CropDraft) {
    return sendDraft(session, item.draftId, 'discard');
  }

  function finish() {
    void run(async () => {
      // A failed upload may have reached Storage. Offline copies still expire server-side.
      await Promise.allSettled(cards.filter(item => item.status === 'failed').map(discard));
      onClose();
    });
  }

  async function prepare() {
    const updated = [...cards];
    for (const [i, item] of cards.entries()) {
      if (closed(item) || item.uri) continue;
      try {
        updated[i] = { ...item, uri: await prepareCrop(source, item.region), status: 'ready' };
      } catch {
        updated[i] = { ...item, status: 'failed' };
      }
    }
    setCards(updated);
    setEditing(false);
  }

  async function save() {
    if (!card.uri || closed(card)) return;
    const labels = { ...card.labels, name: card.labels.name.trim() };
    if (!isAnalysisOutput(labels)) return;
    let current = card;
    try {
      if (!current.uploaded) {
        await sendDraft(session, current.draftId, 'crop', card.uri);
        current = { ...current, uploaded: true, confirming: true };
      }
      await sendDraft(session, current.draftId, 'confirm-crop', labels);
      replace({ ...current, status: 'saved', uri: undefined, confirming: false });
      account.invalidateWardrobe();
    } catch (reason) {
      if (reason instanceof DraftUnavailable) {
        replace({ ...newDraft(card.region), uri: card.uri, labels, status: 'ready' });
        setError('Taslağın süresi doldu. Yeni taslağı kontrol edip kaydet.');
        return;
      }
      replace({ ...current, status: 'failed' });
      setError('Kayıt doğrulanamadı. Aynı taslakla tekrar dene.');
    }
  }

  function button(label: string, action: () => void, disabled = false, primary = false) {
    return <Pressable key={label} accessibilityRole="button" disabled={busy || disabled} onPress={action}
      style={[styles.button, primary && styles.primary, (busy || disabled) && styles.disabled, { flexGrow: 1, paddingHorizontal: 9 }]}>
      <Text style={[styles.label, primary && styles.white]}>{label}</Text>
    </Pressable>;
  }

  function adjust(delta: Partial<Region>) {
    const region = { ...card.region, ...delta };
    region.width = Math.min(1, Math.max(0.02, region.width));
    region.height = Math.min(1, Math.max(0.02, region.height));
    region.x = Math.max(0, Math.min(1 - region.width, region.x));
    region.y = Math.max(0, Math.min(1 - region.height, region.y));
    replace({ ...card, region });
  }

  const box = card?.region;
  const canEdit = !editing && card && !closed(card) && !card.confirming;
  return (
    <Modal animationType="slide" onRequestClose={finish}>
      <ScrollView contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>Tek kareden ekle</Text>
          {!card && <>
            <Text style={styles.body}>Düz zeminde en fazla beş parçayı aralıklı yerleştir. Yüz veya kişisel bilgi içeren fotoğraf seçme.</Text>
            <Text style={styles.caption}>Parçaları bul ve arka planı temizle işlemleri için fotoğraf KombinAI sunucusunda bellekte işlenir. Gemini’ye gönderilmez. Etiketleri sen girersin. Kaydedilmeyen taslakların süresi en geç 24 saatte dolar.</Text>
          </>}
          {editing && !!source && <View style={{ aspectRatio: ratio, width: '100%' }}>
            <Image source={{ uri: source }} style={{ width: '100%', height: '100%' }} resizeMode="stretch"
              onLoad={({ nativeEvent: { source } }) => setRatio(source.width / source.height)} />
            {cards.map(({ region, draftId, status }, i) => status === 'new' && (
              <Pressable key={draftId} accessibilityLabel={`Alan ${i + 1}`} disabled={busy} onPress={() => setIndex(i)}
                style={{ position: 'absolute', left: `${region.x * 100}%`, top: `${region.y * 100}%`,
                  width: `${region.width * 100}%`, height: `${region.height * 100}%`,
                  borderWidth: 3, borderColor: index === i ? palette.primary : palette.white }}>
                <Text style={[styles.label, { backgroundColor: palette.white, alignSelf: 'flex-start' }]}> {i + 1} </Text>
              </Pressable>
            ))}
          </View>}
          {!card && <>
            {!!source && button('Parçaları bul', () => void run(() => account.run(() => detectItems(session, source), boxes => {
              setEmpty(!boxes.length);
              setCards(boxes.map(newDraft));
            })), false, true)}
            {empty && <>
              <Text style={styles.body}>Ayrı parçalar bulunamadı.</Text>
              {button('Tek parça olarak devam et', () => onSingle(source))}
            </>}
            {button('Galeriden seç', () => void run(() => pickPhoto(account, 'multi', uri => {
              setSource(uri);
              setEmpty(false);
            })), false, !source)}
          </>}
          {card && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {cards.map((item, i) => button(`${i + 1}${item.status === 'saved' ? ' · Kayıtlı' :
              item.status === 'skipped' ? ' · Atlandı' : item.status === 'failed' ? ' · Hata' : ''}`,
            () => { setIndex(i); setError(''); }, closed(item) || (editing && item.status !== 'new'), i === index))}
          </View>}
          {editing && box && <>
            <Text style={styles.label}>{index + 1}. alanı taşı veya boyutlandır</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {button('Sol', () => adjust({ x: box.x - 0.02 }))}
              {button('Sağ', () => adjust({ x: box.x + 0.02 }))}
              {button('Yukarı', () => adjust({ y: box.y - 0.02 }))}
              {button('Aşağı', () => adjust({ y: box.y + 0.02 }))}
              {button('Daralt', () => adjust({ width: box.width - 0.02 }))}
              {button('Genişlet', () => adjust({ width: box.width + 0.02 }))}
              {button('Kısalt', () => adjust({ height: box.height - 0.02 }))}
              {button('Uzat', () => adjust({ height: box.height + 0.02 }))}
            </View>
            {button('Kırpımları hazırla', () => void run(prepare), false, true)}
          </>}
          {!editing && card && !done && <>
            {!!card.uri && <Image source={{ uri: card.uri }} resizeMode="contain" style={[styles.image, styles.preview]} />}
            {canEdit && <>
              {button('Alanı düzenle', () => void run(async () => {
                await discard(card);
                replace({ ...newDraft(card.region), labels: card.labels });
                setEditing(true);
              }))}
              {card.uri && button('Arka planı temizle', () => void run(async () => {
                const uri = await requestCleanPhoto(session, card.uri!);
                await discard(card);
                replace({ ...newDraft(card.region), labels: card.labels, uri, status: 'ready' });
              }))}
            </>}
            {!card.uri ? <>
              <Text style={styles.error}>Kırpım hazırlanamadı.</Text>
              {button('Tekrar dene', () => void run(prepare))}
            </> : <>
              <GarmentFields labels={card.labels} disabled={busy || !!card.confirming}
                onChange={labels => replace({ ...card, labels })} />
              {button(card.status === 'failed' ? 'Tekrar dene' : 'Dolaba kaydet', () => void run(save),
                !isAnalysisOutput({ ...card.labels, name: card.labels.name.trim() }), true)}
            </>}
            {canEdit && button('Atla', () => void run(async () => {
              await discard(card);
              replace({ ...card, status: 'skipped', uri: undefined });
            }))}
          </>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {busy && <Text style={styles.caption}>İşleniyor…</Text>}
          {button(done ? 'Bitir' : 'Vazgeç', finish, false, done)}
        </View>
      </ScrollView>
    </Modal>
  );
}
