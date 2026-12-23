import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  categories, colors, subtypes, type Category, type Color, type Garment, type GarmentLabels,
} from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { type Deletion, deleteGarment, updateGarment } from './wardrobeRepository';

export const categoryNames: Record<Category, string> = {
  top: 'Üst', bottom: 'Alt', one_piece: 'Tek parça', outerwear: 'Dış giyim',
  footwear: 'Ayakkabı', accessory: 'Aksesuar',
};

export const colorNames: Record<Color, string> = {
  black: 'Siyah', white: 'Beyaz', gray: 'Gri', beige: 'Bej', brown: 'Kahverengi', blue: 'Mavi',
  green: 'Yeşil', red: 'Kırmızı', orange: 'Turuncu', yellow: 'Sarı', purple: 'Mor', pink: 'Pembe',
  multicolor: 'Çok renkli', unknown: 'Bilinmiyor',
};

type Subtype = NonNullable<GarmentLabels['subtype']>;
export const subtypeNames: Record<Subtype, string> = {
  tshirt: 'Tişört', shirt: 'Gömlek', blouse: 'Bluz', sweater: 'Kazak', hoodie: 'Kapüşonlu sweatshirt',
  trousers: 'Pantolon', jeans: 'Kot pantolon', shorts: 'Şort', skirt: 'Etek', dress: 'Elbise',
  jumpsuit: 'Tulum', jacket: 'Ceket', coat: 'Kaban', trench_coat: 'Trençkot', sneakers: 'Spor ayakkabı',
  boots: 'Bot', sandals: 'Sandalet', heels: 'Topuklu ayakkabı', bag: 'Çanta', belt: 'Kemer',
  jewelry: 'Takı', hat: 'Şapka', scarf: 'Atkı',
};

function Choice<T extends string>({ label, value, options, names, onChange, disabled }: {
  label: string; value: T; options: readonly T[]; names: Record<T, string>;
  onChange: (value: T) => void; disabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${names[value]}`}
        accessibilityState={{ expanded }} style={styles.row} disabled={disabled}
        onPress={() => setExpanded(!expanded)}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{names[value]}</Text>
        <Text style={styles.label}>{expanded ? '−' : '+'}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.options}>
          {options.map(option => (
            <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: value === option }}
              disabled={disabled} style={[styles.option, option === value && styles.active]}
              onPress={() => { onChange(option); setExpanded(false); }}>
              <Text style={[styles.label, value === option && styles.white]}>{names[option]}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function GarmentFields({ labels, onChange, disabled }: {
  labels: GarmentLabels; onChange: (labels: GarmentLabels) => void; disabled: boolean;
}) {
  const { name, category, color, subtype } = labels;
  return (
    <View style={styles.form}>
      <Text style={styles.label}>Parça adı</Text>
      <TextInput accessibilityLabel="Parça adı" value={name} editable={!disabled}
        onChangeText={value => onChange({ ...labels, name: value })} style={styles.input} />
      {!name.trim() && <Text style={styles.error}>Parça adını gir.</Text>}
      <Choice<Category> label="Kategori" value={category} options={categories} names={categoryNames}
        disabled={disabled} onChange={next => {
          if (category !== next) onChange({ name, category: next, color, subtype: null });
        }} />
      <Choice<Color> label="Renk" value={color} options={colors} names={colorNames}
        disabled={disabled} onChange={value => onChange({ ...labels, color: value })} />
      <Choice<Subtype | 'unknown'> label="Tür" value={subtype ?? 'unknown'} options={[...subtypes[category], 'unknown']}
        names={{ ...subtypeNames, unknown: 'Bilinmiyor' }} disabled={disabled}
        onChange={next => onChange({ ...labels, subtype: next === 'unknown' ? null : next } as GarmentLabels)} />
    </View>
  );
}

export function GarmentEditor({ account, item, uri, onCancel, onSaved, onRefreshAfterDelete, onSuggest }: {
  account: Account; item: Garment; uri?: string; onCancel: () => void; onSaved: () => void;
  onRefreshAfterDelete: () => void; onSuggest: () => void;
}) {
  const [labels, setLabels] = useState<GarmentLabels>(item);
  const { name, category, color, subtype } = labels;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [deletion, setDeletion] = useState<Deletion | 'loading' | 'error' | 'uncertain'>();
  const changed = name.trim() !== item.name || category !== item.category ||
    color !== item.color || subtype !== item.subtype;
  const disabled = busy || !changed || !name.trim();

  async function save() {
    if (disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      await account.run(() => updateGarment(account.session, item, labels), onSaved);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }

  async function remove(confirmed: string[] | null) {
    if (busy) return;
    setBusy(true);
    setDeletion('loading');
    try {
      await account.run(() => deleteGarment(account.session, item.id, confirmed), response => {
        if (response.result === 'deleted' || response.result === 'missing') onRefreshAfterDelete();
        else setDeletion(response);
      });
    } catch {
      setDeletion(confirmed !== null || deletion === 'uncertain' ? 'uncertain' : 'error');
    } finally {
      setBusy(false);
    }
  }

  if (deletion) {
    const cancel = () => {
      if (busy) return;
      if (deletion === 'uncertain') onRefreshAfterDelete();
      else setDeletion(undefined);
    };
    return (
      <Modal animationType="slide" onRequestClose={cancel}>
        <ScrollView key="delete" contentContainerStyle={styles.page}>
          <View style={styles.content}>
            <Text accessibilityRole="header" style={styles.title}>Parça silinsin mi?</Text>
            {uri && <Image source={{ uri }} resizeMode="contain" style={styles.image} accessibilityLabel={item.name} />}
            <Text style={styles.description}>“{item.name}” ve fotoğrafı kalıcı olarak silinecek.</Text>
            {deletion === 'loading' ? (
              <Text accessibilityLiveRegion="polite" style={styles.label}>İşlem sürüyor…</Text>
            ) : deletion === 'error' || deletion === 'uncertain' ? (
              <>
                <Text accessibilityRole="alert" style={styles.error}>İşlem doğrulanamadı. Favorileri yeniden kontrol et.</Text>
                <Pressable accessibilityRole="button" style={styles.suggest} onPress={() => void remove(null)}>
                  <Text style={styles.label}>Tekrar dene</Text>
                </Pressable>
              </>
            ) : (
              <>
                {deletion.result === 'changed' && (
                  <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>
                    Favoriler değişti. Güncel listeyi kontrol edip yeniden onayla.
                  </Text>
                )}
                <View style={styles.form}>
                  <Text style={styles.label}>{deletion.favorites.length
                    ? 'Favorilerden kaldırılacak kombinler' : 'Bu parçayı içeren favorin yok.'}</Text>
                  {deletion.favorites.map(favorite => (
                    <Text key={favorite.id} style={styles.description}>{favorite.names.join(' · ')}</Text>
                  ))}
                </View>
                <Pressable accessibilityRole="button" style={[styles.suggest, styles.danger]}
                  onPress={() => void remove(deletion.favorites.map(favorite => favorite.id))}>
                  <Text style={[styles.label, styles.white]}>Silmeyi onayla</Text>
                </Pressable>
              </>
            )}
            <Pressable accessibilityRole="button" disabled={busy} style={styles.suggest} onPress={cancel}>
              <Text style={styles.label}>Vazgeç</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Modal>
    );
  }

  return (
    <Modal animationType="slide" onRequestClose={() => { if (!busy) onCancel(); }}>
      <ScrollView contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>Parça ayrıntıları</Text>
          {uri && <Image source={{ uri }} resizeMode="contain" style={styles.image} accessibilityLabel={`${item.name} fotoğrafı`} />}
          <Pressable accessibilityRole="button" disabled={busy || changed} onPress={onSuggest}
            style={[styles.suggest, styles.active, (busy || changed) && styles.disabled]}>
            <Text style={[styles.label, styles.white]}>Bu parçayla kombin öner</Text>
          </Pressable>
          <GarmentFields labels={labels} onChange={setLabels} disabled={busy} />
          {failed && (
            <>
              <Text style={styles.error} accessibilityRole="alert">
                Kaydedilemedi. Tekrar dene veya güncel kaydı görmek için dolabı yenile.
              </Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={onSaved}>
                <Text style={styles.label}>Değişiklikleri bırak ve yenile</Text>
              </Pressable>
            </>
          )}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={onCancel}>
              <Text style={styles.label}>Vazgeç</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={[styles.button, styles.active, disabled && styles.disabled]}
              disabled={disabled} onPress={() => void save()}>
              <Text style={[styles.label, styles.white]}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" style={styles.suggest} disabled={busy} onPress={() => void remove(null)}>
            <Text style={styles.error}>Parçayı sil</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: 'center', backgroundColor: '#F7F5EF', paddingHorizontal: 16, paddingVertical: 52 },
  content: { width: '100%', maxWidth: 480, gap: 16 },
  title: { color: '#20241F', fontSize: 32, fontFamily: 'serif' },
  image: { width: '100%', height: 210, backgroundColor: '#EFEFE9', borderRadius: 16 },
  form: { padding: 16, gap: 8, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DEDFD7' },
  label: { fontSize: 16, color: '#344E41', fontWeight: '600' },
  input: { fontSize: 17, color: '#20241F', minHeight: 50, borderRadius: 10, borderWidth: 1, borderColor: '#949E94', padding: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderColor: '#E2E5DE' },
  value: { flex: 1, textAlign: 'right', fontSize: 16, color: '#20241F' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 8 },
  option: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#EFF2EC' },
  actions: { flexDirection: 'row', gap: 12 },
  suggest: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 12,
    borderColor: '#344E41', borderWidth: 1, backgroundColor: '#FFFFFF' },
  active: { backgroundColor: '#344E41' },
  disabled: { opacity: 0.55 },
  white: { color: '#FFFFFF' },
  error: { color: '#9F3023', fontSize: 15 },
  danger: { backgroundColor: '#9F3023' },
  description: { color: '#20241F', fontSize: 17, lineHeight: 24 },
});
