import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';

import { categories, type Category, type WardrobeSnapshot } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { AccountScreen } from '../account/AccountScreen';
import { FavoritesScreen } from '../favorites/FavoritesScreen';
import { useFavorites } from '../favorites/useFavorites';
import { OutfitScreen } from '../outfits/OutfitScreen';
import { GarmentCard, type Selection } from './GarmentCard';
import { categoryNames, GarmentEditor } from './GarmentEditor';
import { PhotoIntakeScreen } from './PhotoIntakeScreen';
import { pickPhoto } from './photoPicker';
import { getWardrobe, InactiveAccount, WardrobeUnavailable } from './wardrobeRepository';

export function WardrobeScreen({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [snapshot, setSnapshot] = useState<WardrobeSnapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Category | null>(null);
  const [selected, setSelected] = useState<Selection>();
  const [intake, setIntake] = useState<{ uri?: string; failed?: boolean }>();
  const [outfit, setOutfit] = useState<{ anchorId?: string }>();
  const [showFavorites, setShowFavorites] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const screen = showFavorites ? 'favorites' : outfit ? 'outfits' : 'wardrobe';
  const favorites = useFavorites(account, screen);
  const modalOpen = !!intake || !!selected || screen !== 'wardrobe';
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

  const refreshFavorites = favorites.refresh;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      refreshFavorites();
      if (screen === 'wardrobe' && !selected && !intake) setAttempt(value => value + 1);
    });
    return () => subscription.remove();
  }, [screen, selected, intake, refreshFavorites]);

  useEffect(() => {
    if (screen !== 'wardrobe') return;
    let active = true;
    void account.run(() => getWardrobe(account.session), data => {
      if (!active) return;
      account.cache.wardrobe = data;
      setFailed(false);
      setFilter(current => data.garments.some(item => item.category === current) ? current : null);
      setSnapshot(data);
    }).catch(error => {
      if (!active) return;
      if (error instanceof InactiveAccount) return onLogout();
      if (error instanceof WardrobeUnavailable) setSnapshot(account.cache.wardrobe);
      else {
        account.invalidateWardrobe();
        setSnapshot(undefined);
      }
      setFailed(true);
    });
    return () => { active = false; };
  }, [account, attempt, screen, onLogout]);

  const reload = useCallback(() => {
    setOutfit(undefined);
    setSnapshot(undefined);
    setFailed(false);
    setSelected(undefined);
    setFilter(null);
    setAttempt(value => value + 1);
  }, []);

  const invalidate = useCallback(() => {
    account.invalidateWardrobe();
    reload();
  }, [account, reload]);

  if (showAccount) {
    return <AccountScreen account={account} onClose={() => setShowAccount(false)} onLogout={onLogout} />;
  }

  const items = snapshot?.garments ?? [];
  const visible = filter ? items.filter(item => item.category === filter) : items;
  const filters = [null, ...categories.filter(category => items.some(item => item.category === category))];

  return (
    <View style={styles.page}>
      <View style={[styles.content, screen !== 'wardrobe' && styles.hidden]} accessibilityElementsHidden={modalOpen}
        importantForAccessibility={modalOpen ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.row}>
          <Text style={styles.brand}>KombinAI</Text>
          <Pressable accessibilityRole="button" onPress={() => setShowFavorites(true)} style={styles.link}>
            <Text style={styles.label}>Favoriler</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setShowAccount(true)} style={styles.link}>
            <Text style={styles.label}>Hesap</Text>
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
        {favorites.items && !!favorites.error && (
          <Text accessibilityRole="alert" style={styles.error}>{favorites.error}</Text>
        )}
        {failed && snapshot && (
          <Text accessibilityLiveRegion="polite" style={styles.caption}>Son yüklenen dolap gösteriliyor. Yenilemek için aşağı çek.</Text>
        )}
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
        <FlatList testID="wardrobe-list" key={columns} numColumns={columns} data={visible} keyExtractor={item => item.id}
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
                {snapshot ? 'Dolabında henüz parça yok.' : failed ? 'Dolabın yüklenemedi.' : 'Dolabın yükleniyor…'}
              </Text>
              {failed && (
                <Pressable accessibilityRole="button" style={[styles.chip, styles.active]} onPress={reload}>
                  <Text style={[styles.label, styles.white]}>Tekrar dene</Text>
                </Pressable>
              )}
            </View>
          }
        />
        {snapshot && (
          <Pressable accessibilityRole="button" style={[styles.suggest, styles.active]} onPress={() => setOutfit({})}>
            <Text style={[styles.label, styles.white]}>Kombin öner</Text>
          </Pressable>
        )}
      </View>
      {selected && <GarmentEditor {...selected} account={account} onCancel={() => setSelected(undefined)}
        onSaved={invalidate} onRefreshAfterDelete={() => {
          account.invalidatePhoto(selected.item.photoPath);
          favorites.invalidate();
          invalidate();
        }} onSuggest={() => { setSelected(undefined); setOutfit({ anchorId: selected.item.id }); }} />}
      {showFavorites && <FavoritesScreen account={account} favorites={favorites} onClose={() => setShowFavorites(false)} />}
      {outfit && snapshot && <OutfitScreen account={account} snapshot={snapshot} anchorId={outfit.anchorId} favorites={favorites}
        onClose={() => setOutfit(undefined)} onStale={invalidate}
        onAdd={() => { setOutfit(undefined); setIntake({}); }} />}
      {intake && <PhotoIntakeScreen account={account} initialUri={intake.uri} initialFailure={intake.failed}
        onCancel={() => setIntake(undefined)} onSaved={() => { setIntake(undefined); invalidate(); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7F5EF', alignItems: 'center' },
  hidden: { display: 'none' },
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
  suggest: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 14,
    marginTop: 12, marginBottom: 36 },
  caption: { color: '#58665C', fontSize: 14 },
  error: { color: '#9F3023', fontSize: 15, marginBottom: 12 },
});
