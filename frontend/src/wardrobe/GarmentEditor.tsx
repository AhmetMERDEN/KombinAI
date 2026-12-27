import { font, palette } from '../theme';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  categories, colorNames, colors, featureNames, subtypes, subtypeNames,
  type Category, type Color, type Garment, type GarmentFeatures, type GarmentLabels,
} from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { type Deletion, deleteGarment, updateGarment } from './wardrobeRepository';

export const categoryNames: Record<Category, string> = {
  top: 'Üst', bottom: 'Alt', one_piece: 'Tek parça', outerwear: 'Dış giyim',
  footwear: 'Ayakkabı', accessory: 'Aksesuar',
};

export { colorNames };

type Subtype = NonNullable<GarmentLabels['subtype']>;
export { subtypeNames };

const featureLabels = {
  fabricLook: 'Kumaş görünümü', texture: 'Doku', pattern: 'Desen', fit: 'Kalıp', style: 'Tarz', seasons: 'Mevsim',
} satisfies Record<keyof GarmentFeatures, string>;
const featureKeys = Object.keys(featureLabels) as (keyof GarmentFeatures)[];
const seasons = Object.keys(featureNames.seasons) as (keyof typeof featureNames.seasons)[];

export function featureSummary(features: GarmentFeatures = {}) {
  return featureKeys.flatMap(key => {
    const value = features[key];
    if (!value?.length) return [];
    const names: Record<string, string> = featureNames[key];
    const values = typeof value === 'string' ? [value] : value;
    return [`${featureLabels[key]}: ${values.map(option => names[option]).join(', ')}`];
  }).join(' · ');
}

function Choice<T extends string>({ label, value, options, names, onChange, onClear, disabled }: {
  label: string; value: T | T[] | undefined; options: readonly T[]; names: Record<T, string>;
  onChange: (value: T) => void; onClear?: () => void; disabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const display = (option: T) => names[option] ?? option;
  const selected = Array.isArray(value) ? value : value ? [value] : [];
  const summary = selected.map(display).join(', ') || 'Belirtilmedi';
  const choices = typeof value !== 'string' || options.includes(value) ? options : [
    value, ...options.filter(option => display(option).toLocaleLowerCase('tr') !== value.toLocaleLowerCase('tr')),
  ];
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${summary}`}
        accessibilityState={{ expanded }} style={styles.row} disabled={disabled}
        onPress={() => setExpanded(!expanded)}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{summary}</Text>
        <Text style={styles.label}>{expanded ? '−' : '+'}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.options}>
          {choices.map(option => (
            <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: selected.includes(option) }}
              disabled={disabled} style={[styles.option, selected.includes(option) && styles.active]}
              onPress={() => { onChange(option); if (!Array.isArray(value)) setExpanded(false); }}>
              <Text style={[styles.label, selected.includes(option) && styles.white]}>{display(option)}</Text>
            </Pressable>
          ))}
          {onClear && selected.length > 0 && (
            <Pressable accessibilityRole="button" disabled={disabled} style={styles.option}
              onPress={() => { onClear(); setExpanded(false); }}>
              <Text style={styles.label}>Temizle</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export function GarmentFields({ labels, onChange, disabled }: {
  labels: GarmentLabels; onChange: (labels: GarmentLabels) => void; disabled: boolean;
}) {
  const { name, category, color, subtype } = labels;
  const features = labels.features ?? {};
  function clearFeature(key: keyof GarmentFeatures) {
    const next = { ...features };
    delete next[key];
    onChange({ ...labels, features: next });
  }
  const selectedSeasons = features.seasons ?? [];
  return (
    <View style={styles.form}>
      <Text style={styles.label}>Parça adı</Text>
      <TextInput accessibilityLabel="Parça adı" value={name} editable={!disabled}
        onChangeText={value => onChange({ ...labels, name: value })} style={styles.input} />
      {!name.trim() && <Text style={styles.error}>Parça adını gir.</Text>}
      <Choice<Category> label="Kategori" value={category} options={categories} names={categoryNames}
        disabled={disabled} onChange={next => {
          if (category === next) return;
          const { fit, ...features } = labels.features ?? {};
          onChange({ name, category: next, color, subtype: null, features: fit ? features : labels.features });
        }} />
      <Choice<Color> label="Renk" value={color} options={colors} names={colorNames}
        disabled={disabled} onChange={value => onChange({ ...labels, color: value })} />
      <Choice<Subtype | 'unknown'> label="Tür" value={subtype ?? 'unknown'} options={[...subtypes[category], 'unknown']}
        names={{ ...subtypeNames, unknown: 'Bilinmiyor' }} disabled={disabled}
        onChange={next => onChange({ ...labels, subtype: next === 'unknown' ? null : next })} />
      <Text style={styles.label}>İsteğe bağlı özellikler</Text>
      {featureKeys.map(key => {
        if (key === 'seasons' || (key === 'fit' && (category === 'footwear' || category === 'accessory'))) return null;
        const names = featureNames[key];
        return <Choice key={key} label={featureLabels[key]} value={features[key]} names={names}
          options={Object.keys(names)} disabled={disabled} onClear={() => clearFeature(key)}
          onChange={value => onChange({ ...labels, features: { ...features, [key]: value } })} />;
      })}
      <Choice label={featureLabels.seasons} value={selectedSeasons} names={featureNames.seasons}
        options={seasons} disabled={disabled} onClear={() => clearFeature('seasons')}
        onChange={value => {
          const next = seasons.filter(season => selectedSeasons.includes(season) !== (season === value));
          if (!next.length) clearFeature('seasons');
          else onChange({ ...labels, features: { ...features, seasons: next } });
        }} />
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
    color !== item.color || subtype !== item.subtype || featureKeys.some(key => {
      if (key !== 'seasons') return labels.features?.[key] !== item.features?.[key];
      return seasons.some(season => !!labels.features?.seasons?.includes(season) !== !!item.features?.seasons?.includes(season));
    });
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
  page: { flexGrow: 1, alignItems: 'center', backgroundColor: palette.surface, paddingHorizontal: 16, paddingVertical: 52 },
  content: { width: '100%', maxWidth: 480, gap: 16 },
  title: { color: palette.ink, fontSize: 32, fontFamily: font.display },
  image: { width: '100%', height: 210, backgroundColor: palette.low, borderRadius: 16 },
  form: { padding: 16, gap: 8, borderRadius: 16, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.container },
  label: { fontSize: 16, color: palette.primary, fontFamily: font.label },
  input: { fontSize: 17, color: palette.ink, minHeight: 50, borderRadius: 10, borderWidth: 1, borderColor: palette.outline, padding: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderColor: palette.container },
  value: { flex: 1, textAlign: 'right', fontSize: 16, color: palette.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 8 },
  option: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.container },
  actions: { flexDirection: 'row', gap: 12 },
  suggest: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 12,
    borderColor: palette.primary, borderWidth: 1, backgroundColor: palette.white },
  active: { backgroundColor: palette.primary },
  disabled: { opacity: 0.55 },
  white: { color: palette.white },
  error: { color: palette.error, fontSize: 15 },
  danger: { backgroundColor: palette.error },
  description: { fontFamily: font.body, color: palette.ink, fontSize: 17, lineHeight: 24 },
});
