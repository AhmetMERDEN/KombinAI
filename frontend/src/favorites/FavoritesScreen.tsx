import { useCallback, useEffect, useState } from 'react';
import { BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Account } from '../../session';
import { GarmentCard, OutfitPieces } from '../wardrobe/GarmentCard';
import { categoryNames, colorNames } from '../wardrobe/GarmentEditor';
import type { Favorites } from './useFavorites';

export function FavoritesScreen({ account, favorites, onClose }: {
  account: Account; favorites: Favorites; onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const { items, loading, saving, error, refresh, toggle } = favorites;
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
    <View style={styles.page} accessibilityViewIsModal>
      <Pressable accessibilityRole="button" style={styles.back} onPress={back}>
        <Text style={styles.link}>{selected ? 'Favorilere dön' : 'Dolaba dön'}</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>{selected ? 'Kombin ayrıntısı' : 'Favoriler'}</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {selected ? (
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
      ) : (
        <FlatList testID="favorites-list" data={items} keyExtractor={item => item.id}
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
            <View style={styles.card}>
              <OutfitPieces account={account} garments={item.garments} />
              <Pressable accessibilityRole="button" style={styles.button} onPress={() => setSelectedId(item.id)}
                accessibilityHint={item.garments.map(piece => piece.name).join(', ')}>
                <Text style={styles.link}>Kombini aç</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 600, paddingHorizontal: 16, paddingTop: 48 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: '#344E41', fontSize: 16, fontWeight: '600' },
  title: { fontFamily: 'serif', fontSize: 34, color: '#20241F', marginBottom: 18 },
  list: { flexGrow: 1, gap: 16, paddingBottom: 48 },
  empty: { flex: 1, gap: 10, alignItems: 'center', justifyContent: 'center', paddingBottom: 80 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: '#DEDFD7' },
  piece: { width: '60%', maxWidth: 260, alignSelf: 'center' },
  caption: { color: '#58665C', fontSize: 16, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#344E41',
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  error: { color: '#9F3023', fontSize: 15, marginBottom: 12 },
});
