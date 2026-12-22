import { fromByteArray } from 'base64-js';
import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';

import { categories, type Category, type Garment, type WardrobeSnapshot } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { categoryNames, colorNames, GarmentEditor } from './GarmentEditor';
import { PhotoIntakeScreen } from './PhotoIntakeScreen';
import { pickPhoto } from './photoPicker';
import { getWardrobe } from './wardrobeRepository';

type Selection = { item: Garment; uri?: string };

function GarmentCard({ account, item, setSelected }: {
  account: Account; item: Garment; setSelected: Dispatch<SetStateAction<Selection | undefined>>;
}) {
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void account.loadPhoto(item.photoPath, bytes => {
      if (!active) return;
      const source = 'data:image/jpeg;base64,' + fromByteArray(bytes);
      setUri(source);
      setSelected(current => current?.item === item ? { item, uri: source } : current);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [account, item, setSelected]);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.name}
      accessibilityHint="Parça ayrıntılarını açar" onPress={() => setSelected({ item, uri: failed ? undefined : uri })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.photo}>
        {failed ? <Text style={styles.caption}>Fotoğraf yüklenemedi</Text>
          : uri ? <Image source={{ uri }} resizeMode="contain" accessibilityLabel={`${item.name} fotoğrafı`}
              style={StyleSheet.absoluteFill} onError={() => setFailed(true)} />
          : <ActivityIndicator color="#344E41" accessibilityLabel="Fotoğraf yükleniyor" />}
      </View>
      <View style={styles.details}>
        <Text numberOfLines={1} style={styles.name}>{item.name}</Text>
        <Text numberOfLines={1} style={styles.caption}>{categoryNames[item.category]} · {colorNames[item.color]}</Text>
      </View>
    </Pressable>
  );
}

export function WardrobeScreen({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [snapshot, setSnapshot] = useState<WardrobeSnapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Category | null>(null);
  const [selected, setSelected] = useState<Selection>();
  const [intake, setIntake] = useState<{ uri?: string; failed?: boolean }>();
  const modalOpen = !!intake || !!selected;
  const { width } = useWindowDimensions();
  const columns = width >= 768 ? 4 : 2;
  const contentWidth = Math.min(width, 1000) - 32;
  const cardWidth = (contentWidth - (columns - 1) * 12) / columns;

  useEffect(() => {
    let active = true;
    void pickPhoto(account, 'pending', uri => {
      if (active) setIntake(current => current ?? { uri });
    }).catch(() => {
      // A recovery failure must not block access to the wardrobe.
      if (active) setIntake(current => current ?? { failed: true });
    });
    return () => { active = false; };
  }, [account]);

  useEffect(() => {
    let active = true;
    void account.run(() => getWardrobe(account.session), data => {
      if (!active) return;
      account.cache.items = data.garments;
      setSnapshot(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [account, attempt]);

  function reload() {
    setSnapshot(undefined);
    setFailed(false);
    setSelected(undefined);
    setFilter(null);
    setAttempt(value => value + 1);
  }

  const items = snapshot?.garments ?? [];
  const visible = filter ? items.filter(item => item.category === filter) : items;
  const filters = [null, ...categories.filter(category => items.some(item => item.category === category))];

  return (
    <View style={styles.page}>
      <View style={styles.content} accessibilityElementsHidden={modalOpen}
        importantForAccessibility={modalOpen ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.row}>
          <Text style={styles.brand}>KombinAI</Text>
          <Pressable accessibilityRole="button" onPress={onLogout} style={styles.link}>
            <Text style={styles.label}>Çıkış yap</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <View>
            <Text accessibilityRole="header" style={styles.title}>Dolabım</Text>
            {snapshot && <Text style={styles.caption}>{items.length} parça</Text>}
          </View>
          {snapshot && (
            <Pressable accessibilityRole="button" style={[styles.chip, styles.active]} onPress={() => setIntake({})}>
              <Text style={[styles.label, styles.white]}>Parça ekle</Text>
            </Pressable>
          )}
        </View>
        {items.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}
            contentContainerStyle={styles.options}>
            {filters.map(category => (
              <Pressable key={category ?? 'all'} accessibilityRole="button"
                accessibilityState={{ selected: category === filter }} onPress={() => setFilter(category)}
                style={[styles.chip, category === filter && styles.active]}>
                <Text style={[styles.label, category === filter && styles.white]}>
                  {category ? categoryNames[category] : 'Tümü'}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <FlatList key={columns} numColumns={columns} data={visible} keyExtractor={item => item.id}
          initialNumToRender={3} windowSize={3} columnWrapperStyle={styles.options}
          contentContainerStyle={styles.list} refreshing={false} onRefresh={snapshot ? reload : undefined}
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              <GarmentCard key={item.photoPath} item={item} account={account} setSelected={setSelected} />
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              {!snapshot && !failed && <ActivityIndicator size="large" color="#344E41" />}
              <Text style={styles.message} accessibilityLiveRegion="polite">
                {failed ? 'Dolabın yüklenemedi.' : snapshot ? 'Dolabında henüz parça yok.' : 'Dolabın yükleniyor…'}
              </Text>
              {failed && (
                <Pressable accessibilityRole="button" style={[styles.chip, styles.active]} onPress={reload}>
                  <Text style={[styles.label, styles.white]}>Tekrar dene</Text>
                </Pressable>
              )}
            </View>
          }
        />
      </View>
      {selected && <GarmentEditor {...selected} account={account} onCancel={() => setSelected(undefined)} onSaved={reload} />}
      {intake && <PhotoIntakeScreen account={account} initialUri={intake.uri} initialFailure={intake.failed}
        onCancel={() => setIntake(undefined)} onSaved={() => { setIntake(undefined); reload(); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7F5EF', alignItems: 'center' },
  content: { flex: 1, width: '100%', maxWidth: 1000, paddingHorizontal: 16, paddingTop: 48 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  brand: { color: '#344E41', fontSize: 19, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#20241F', fontSize: 38, fontFamily: 'serif' },
  label: { color: '#344E41', fontWeight: '600', fontSize: 15 },
  link: { minHeight: 44, justifyContent: 'center' },
  filters: { flexGrow: 0, marginBottom: 18 },
  options: { gap: 12 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 24, paddingHorizontal: 18,
    borderWidth: 1, borderColor: '#CED5CB', backgroundColor: '#FFFFFF' },
  active: { backgroundColor: '#344E41', borderColor: '#344E41' },
  white: { color: '#FFFFFF' },
  list: { flexGrow: 1, paddingBottom: 48, gap: 14 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingBottom: 80 },
  message: { color: '#344E41', fontSize: 18, textAlign: 'center' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: '#DEDFD7', overflow: 'hidden', backgroundColor: '#FFFFFF' },
  pressed: { opacity: 0.7 },
  photo: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFEFE9' },
  details: { padding: 12, gap: 5 },
  name: { color: '#20241F', fontSize: 16, fontWeight: '600' },
  caption: { color: '#58665C', fontSize: 14 },
});
