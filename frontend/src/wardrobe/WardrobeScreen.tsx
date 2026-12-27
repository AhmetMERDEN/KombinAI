import Icon from '@expo/vector-icons/MaterialIcons';
import { font, palette } from '../theme';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';

import { categories, type Category, type WardrobeSnapshot } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { useStyle } from '../account/style';
import { AccountScreen } from '../account/AccountScreen';
import { FavoritesScreen } from '../favorites/FavoritesScreen';
import { useFavorites } from '../favorites/useFavorites';
import { OutfitScreen } from '../outfits/OutfitScreen';
import { GarmentCard, type Selection } from './GarmentCard';
import { categoryNames, GarmentEditor } from './GarmentEditor';
import { PhotoIntakeScreen } from './PhotoIntakeScreen';
import { MultiPhotoScreen } from './MultiPhotoScreen';
import { pickPhoto } from './photoPicker';
import { getWardrobe, InactiveAccount, WardrobeUnavailable } from './wardrobeRepository';

export function WardrobeScreen({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [snapshot, setSnapshot] = useState<WardrobeSnapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Category | null>(null);
  const [selected, setSelected] = useState<Selection>();
  const [intake, setIntake] = useState<{ uri?: string; failed?: boolean; multi?: boolean }>();
  const [outfit, setOutfit] = useState<{ anchorId?: string }>();
  const [showFavorites, setShowFavorites] = useState(false);
  const [single, setSingle] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const screen = showFavorites ? 'favorites' : outfit ? 'outfits' : 'wardrobe';
  const preference = useStyle(account);
  const refreshStyle = preference.refresh;
  const favorites = useFavorites(account, screen);
  const modalOpen = !!intake || !!selected || screen !== 'wardrobe';
  const { width } = useWindowDimensions();
  const columns = single ? 1 : width >= 768 ? 4 : 2;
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
      void refreshStyle();
      if (screen === 'wardrobe' && !selected && !intake) setAttempt(value => value + 1);
    });
    return () => subscription.remove();
  }, [screen, selected, intake, refreshFavorites, refreshStyle]);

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
    void refreshStyle();
    setOutfit(undefined);
    setSnapshot(undefined);
    setFailed(false);
    setSelected(undefined);
    setFilter(null);
    setAttempt(value => value + 1);
  }, [refreshStyle]);

  const invalidate = useCallback(() => {
    account.invalidateWardrobe();
    reload();
  }, [account, reload]);

  if (showAccount) {
    return <AccountScreen preference={preference} account={account} onClose={() => setShowAccount(false)} onLogout={onLogout} />;
  }

  const items = snapshot?.garments ?? [];
  const visible = filter ? items.filter(item => item.category === filter) : items;
  const filters = [null, ...categories.filter(category => items.some(item => item.category === category))];

  return (
    <View style={styles.page}>
      {!outfit && (
        <View style={styles.header}>
          <View style={styles.row}>
            <View style={styles.logo}>
              <Icon name="checkroom" size={26} color={palette.ink} />
              <Text style={styles.brand}>KombinAI</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={single ? 'Izgara görünümü' : 'Liste görünümü'}
              style={styles.control} onPress={() => setSingle(value => !value)}>
              <Icon name={single ? 'grid-view' : 'view-list'} size={24} color={palette.ink} />
            </Pressable>
          </View>
          <View style={styles.tabs}>
            {['Parçalar', 'Kombinler'].map((name, index) => {
              const active = showFavorites === (index === 1);
              return (
                <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: active }}
                  onPress={() => setShowFavorites(index === 1)} style={[styles.tab, active && styles.underline]}>
                  <Text style={[styles.label, !active && styles.muted]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={[styles.content, screen !== 'wardrobe' && styles.hidden]} accessibilityElementsHidden={modalOpen}
        importantForAccessibility={modalOpen ? 'no-hide-descendants' : 'auto'}>
        {snapshot && (
          <View style={styles.summary}>
            <Text accessibilityRole="header" style={styles.label}>Gardırobunda <Text>{items.length} parça</Text> var</Text>
            <Text style={styles.count}>{filters.length - 1} kategori</Text>
          </View>
        )}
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
          initialNumToRender={3} windowSize={3} columnWrapperStyle={single ? undefined : styles.options}
          contentContainerStyle={styles.list} refreshing={false} onRefresh={snapshot ? reload : undefined}
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              <GarmentCard key={item.photoPath} item={item} compact={single} account={account} setSelected={setSelected} />
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              {!snapshot && !failed && <ActivityIndicator size="large" color={palette.primary} />}
              <Icon name="checkroom" size={38} color={palette.accent} />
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
      </View>
      {selected && <GarmentEditor {...selected} account={account} onCancel={() => setSelected(undefined)}
        onSaved={invalidate} onRefreshAfterDelete={() => {
          account.invalidatePhoto(selected.item.photoPath);
          favorites.invalidate();
          invalidate();
        }} onSuggest={() => { setSelected(undefined); setOutfit({ anchorId: selected.item.id }); }} />}
      {showFavorites && <FavoritesScreen single={single} account={account} favorites={favorites} onClose={() => setShowFavorites(false)} />}
      {outfit && snapshot && <OutfitScreen style={preference.style} account={account} snapshot={snapshot} anchorId={outfit.anchorId} favorites={favorites}
        onClose={() => setOutfit(undefined)} onStale={invalidate}
        onAdd={() => { setOutfit(undefined); setIntake({}); }} />}
      {!outfit && (
        <View style={styles.nav}>
          {([
            ['Dolabım', 'checkroom', () => setShowFavorites(false), !showFavorites],
            ['Kombin öner', 'auto-awesome', () => { setShowFavorites(false); setOutfit({}); }, false],
            ['Parça ekle', 'add', () => { setShowFavorites(false); setIntake({}); }, false],
            ['Favoriler', 'favorite-border', () => setShowFavorites(true), showFavorites],
            ['Hesap', 'person-outline', () => setShowAccount(true), false],
          ] as const).map(([name, icon, action, active]) => {
            const add = icon === 'add';
            if (!snapshot && (add || icon === 'auto-awesome')) return null;
            return (
              <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
                accessibilityState={{ selected: active }} style={styles.navItem} onPress={action}>
                <View style={add && styles.add}>
                  <Icon name={icon} size={add ? 28 : 23} color={add ? palette.white : active ? palette.primary : palette.muted} />
                </View>
                {!add && <Text style={[styles.navLabel, !active && styles.muted]}>{name}</Text>}
              </Pressable>
            );
          })}
        </View>
      )}
      {intake?.multi ? <MultiPhotoScreen account={account} onSingle={uri => setIntake({ uri })}
        onClose={() => { setIntake(undefined); invalidate(); }} /> :
        intake && <PhotoIntakeScreen account={account} initialUri={intake.uri} initialFailure={intake.failed}
        onMulti={() => setIntake({ multi: true })}
        onCancel={() => setIntake(undefined)} onSaved={() => { setIntake(undefined); invalidate(); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.surface, alignItems: 'center' },
  hidden: { display: 'none' },
  header: { width: '100%', maxWidth: 1000, paddingHorizontal: 16, paddingTop: 48 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { color: palette.ink, fontFamily: font.display, fontSize: 21 },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderColor: palette.line },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderBottomWidth: 2, borderColor: 'transparent' },
  underline: { borderColor: palette.primary },
  content: { flex: 1, width: '100%', maxWidth: 1000, paddingHorizontal: 16 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginVertical: 16 },
  count: { fontVariant: ['tabular-nums'], fontSize: 12, color: palette.muted },
  label: { color: palette.ink, fontFamily: font.label, fontSize: 15 },
  muted: { color: palette.muted },
  filters: { flexGrow: 0, flexShrink: 0, marginBottom: 14 },
  options: { gap: 12 },
  chip: { minHeight: 40, justifyContent: 'center', borderRadius: 24, paddingHorizontal: 16, backgroundColor: palette.container },
  active: { backgroundColor: palette.primary },
  white: { color: palette.white },
  list: { flexGrow: 1, paddingBottom: 18, gap: 12 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 48, backgroundColor: palette.low, borderRadius: 24 },
  message: { color: palette.muted, fontFamily: font.body, fontSize: 16, textAlign: 'center' },
  nav: { width: '100%', flexDirection: 'row', alignItems: 'center', paddingTop: 10, paddingBottom: 32,
    backgroundColor: palette.white, borderTopWidth: 1, borderColor: palette.line },
  navItem: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { color: palette.ink, fontFamily: font.label, fontSize: 11, textAlign: 'center' },
  add: { backgroundColor: palette.primary, borderRadius: 24, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  caption: { fontFamily: font.body, color: palette.muted, fontSize: 14 },
  error: { color: palette.error, fontSize: 15, marginBottom: 12 },
});
