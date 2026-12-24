import { font, palette } from '../theme';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Account } from '../../session';
import { GarmentCard } from '../wardrobe/GarmentCard';
import { categoryNames, colorNames } from '../wardrobe/GarmentEditor';
import type { Favorites } from './useFavorites';

export function FavoritesScreen({ account, favorites, onClose, single }: {
  single: boolean; account: Account; favorites: Favorites; onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const { items, loading, saving, error, refresh, toggle } = favorites;
  const [size, setSize] = useState<number>();
  const sizes = [...new Set(items?.map(item => item.garments.length))].sort();
  const filter = size && sizes.includes(size) ? size : undefined;
  const visible = filter ? items?.filter(item => item.garments.length === filter) : items;
  const selected = items?.find(item => item.id === selectedId);

  if (selectedId && !selected) setSelectedId(undefined);

  const back = useCallback(() => {
    if (!selected) return onClose();
    setSelectedId(undefined);
    refresh();
  }, [selected, onClose, refresh]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, [back]);

  return (
    <View style={styles.page}>
      {selected ? (
        <Modal onRequestClose={back}>
          <View style={styles.detail}>
            <Pressable accessibilityRole="button" style={styles.back} onPress={back}>
              <Text style={styles.link}>Favorilere dön</Text>
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>Kombin ayrıntısı</Text>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <ScrollView contentContainerStyle={styles.list}>
              {selected.garments.map(piece => (
                <View key={piece.photoPath} style={styles.card}>
                  <View style={styles.piece}>
                    <GarmentCard item={piece} account={account} />
                  </View>
                  <Text style={styles.caption}>{categoryNames[piece.category]} · {colorNames[piece.color] ?? piece.color}</Text>
                </View>
              ))}
              <Pressable accessibilityRole="button" disabled={loading || saving} style={styles.button}
                onPress={() => void toggle(selected.garments, selected)}>
                <Text style={styles.link}>{saving ? 'Kaldırılıyor…' : 'Favoriden çıkar'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </Modal>
      ) : (
        <>
          {items && <Text accessibilityRole="header" style={styles.total}>Gardırobunda {items.length} kombin var</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {sizes.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}>
              {[undefined, ...sizes].map(value => (
                <Pressable key={value ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: value === filter }}
                  onPress={() => setSize(value)} style={[styles.chip, value === filter && styles.active]}>
                  <Text style={[styles.open, value === filter && styles.white]}>{value ? `${value} parçalı` : 'Tümü'}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <FlatList key={single ? 'list' : 'grid'} numColumns={single ? 1 : 2}
            columnWrapperStyle={single ? undefined : styles.columns} testID="favorites-list" data={visible} keyExtractor={item => item.id}
            contentContainerStyle={styles.list} refreshing={loading} onRefresh={refresh}
            initialNumToRender={3} windowSize={3}
            ListEmptyComponent={
              <View style={styles.empty}>
                {loading ? <Text style={styles.caption}>Favoriler yükleniyor…</Text>
                  : !items && error ? (
                    <Pressable accessibilityRole="button" onPress={refresh} style={styles.button}>
                      <Text style={styles.link}>Tekrar dene</Text>
                    </Pressable>
                  ) : (
                    <>
                      <Text style={styles.link}>Henüz favorin yok.</Text>
                      <Text style={styles.caption}>Beğendiğin önerileri “Favoriye ekle” ile kaydet.</Text>
                    </>
                  )}
              </View>
            }
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityLabel="Kombini aç" onPress={() => setSelectedId(item.id)}
                accessibilityHint={item.garments.map(piece => piece.name).join(', ')}
                style={({ pressed }) => [styles.outfit, single && styles.row, pressed && styles.pressed]}>
                <View style={single ? styles.strip : styles.collage}>
                  {item.garments.map(piece => (
                    <View key={piece.photoPath} style={{
                      width: item.garments.length > 2 ? '50%' : '100%',
                      height: item.garments.length === 1 ? '100%' : item.garments.length > 4 ? '33.33%' : '50%',
                    }}>
                      <GarmentCard photoOnly item={piece} account={account} />
                    </View>
                  ))}
                </View>
                <View style={styles.footer}>
                  <Text style={[styles.open, styles.name]} numberOfLines={1}>{item.garments.map(piece => piece.name).join(' · ')}</Text>
                  <Text style={styles.count}>{item.garments.length} parça</Text>
                </View>
              </Pressable>
            )}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 600, paddingHorizontal: 16 },
  detail: { flex: 1, backgroundColor: palette.surface, paddingTop: 48, paddingHorizontal: 16 },
  filters: { flexGrow: 0, flexShrink: 0, marginBottom: 14 },
  chip: { minHeight: 40, justifyContent: 'center', borderRadius: 24, paddingHorizontal: 16, marginRight: 8, backgroundColor: palette.container },
  active: { backgroundColor: palette.primary },
  white: { color: palette.white },
  total: { marginVertical: 16, fontSize: 15, fontFamily: font.label, color: palette.ink },
  columns: { justifyContent: 'space-between' },
  outfit: { width: '48%', borderRadius: 16, overflow: 'hidden', backgroundColor: palette.low },
  row: { width: '100%', flexDirection: 'row', alignItems: 'center' },
  pressed: { opacity: 0.7 },
  collage: { aspectRatio: 3 / 4, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  strip: { width: 100, height: 110, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  footer: { flexDirection: 'row', flexGrow: 1, gap: 4, padding: 10, alignItems: 'center', justifyContent: 'space-between', flexShrink: 1 },
  name: { flex: 1 },
  open: { fontFamily: font.label, color: palette.ink, fontSize: 12 },
  count: { fontSize: 12, fontVariant: ['tabular-nums'], color: palette.muted },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: palette.primary, fontSize: 16, fontFamily: font.label },
  title: { fontFamily: font.display, fontSize: 34, color: palette.ink, marginBottom: 18 },
  list: { flexGrow: 1, gap: 16, paddingBottom: 48 },
  empty: { flex: 1, gap: 10, alignItems: 'center', justifyContent: 'center', paddingBottom: 80 },
  card: { backgroundColor: palette.white, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: palette.container },
  piece: { width: '60%', maxWidth: 260, alignSelf: 'center' },
  caption: { fontFamily: font.body, color: palette.muted, fontSize: 16, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: palette.primary,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  error: { color: palette.error, fontSize: 15, marginBottom: 12 },
});
