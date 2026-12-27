import { font, palette } from '../theme';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { provinceOptions } from '../../../backend/supabase/functions/_shared/provinces';
import type { Context, EventKind, Weather } from '../../../backend/supabase/functions/_shared/context';
import { featureNames, type Category, type HybridRanking, type WardrobeSnapshot } from '../../../backend/supabase/functions/_shared/domain';
import { modelRequestTimeoutMs } from '../../../backend/supabase/functions/_shared/modelTimeout';
import type { Account } from '../../session';
import { styleNames, type Style } from '../account/style';
import type { Favorites } from '../favorites/useFavorites';
import { OutfitPieces } from '../wardrobe/GarmentCard';
import { favoriteScore, outfitKey, recentOutfits } from './personalization';
import { eventNames, fetchWeather, recommendOutfits, type Recommendation } from './recommendOutfits';

type Season = NonNullable<HybridRanking['season']>;

function missingMessage(missing: Category[], anchor?: Category) {
  if (missing.includes('one_piece')) return 'Kombin oluşturmak için bir üst ve alt ya da tek parça bir kıyafet ekle.';
  const piece = missing.includes('bottom') ? 'alt' : 'üst';
  if (anchor === 'top' || anchor === 'bottom') return `Seçtiğin parçayla kombin oluşturmak için bir ${piece} parça ekle.`;
  return `Kombin oluşturmak için bir ${piece} parça veya tek parça bir kıyafet ekle.`;
}

export function OutfitScreen({ style, account, snapshot, anchorId, onClose, onAdd, onStale, favorites }: {
  style: Style | null;
  favorites: Favorites;
  account: Account; snapshot: WardrobeSnapshot; anchorId?: string;
  onClose: () => void; onAdd: () => void; onStale: () => void;
}) {
  const [response, setResult] = useState<{ style: Style | null; data: Recommendation }>();
  const result = response?.style === style ? response.data : undefined;
  const [season, setSeason] = useState<Season>();
  const [context, setContext] = useState<Context>();
  const [query, setQuery] = useState<string>();
  const [province, setProvince] = useState<typeof provinceOptions[number]>();
  const [weather, setWeather] = useState<Weather | null>();
  const loadingWeather = !!province && weather === undefined;

  useEffect(() => {
    if (!province) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setWeather(null);
    }, 8000);
    void account.run(() => fetchWeather(account.session, province.id, controller.signal), data => {
      if (!controller.signal.aborted) setWeather(data);
    }).catch(() => {
      if (!controller.signal.aborted) setWeather(null);
    }).finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [account, province]);

  function start(event?: EventKind) {
    setContext({ event, weather: weather ?? undefined });
  }

  const shown = useRef(new Set<string>());
  const anchor = snapshot.garments.find(item => item.id === anchorId);
  // list_favorites omits style. Use the current wardrobe labels for saved pieces.
  const favoriteOutfits = favorites.personalized && !favorites.loading && favorites.items?.length
    ? favorites.items.map(item => item.garments.map(piece =>
      snapshot.garments.find(garment => garment.id === piece.id) ?? piece))
    : [];

  // Read consent once per request. Favorite edits must not restart an in-flight ranking.
  const readPersonalization = useEffectEvent(() => {
    const recent = account.cache.recentOutfits;
    return favorites.personalized && recent ? { favoriteOutfits, recent } : undefined;
  });

  function retry() {
    setResult(undefined);
    start(context?.event);
  }

  // Only committed results count. Changing consent must not replay the current cards.
  useEffect(() => {
    const recent = account.cache.recentOutfits;
    if (!recent || !result || !('outfits' in result)) return;
    const added: string[] = [];
    for (const { garments } of result.outfits) {
      const key = outfitKey(garments);
      if (shown.current.has(key)) continue;
      shown.current.add(key);
      added.push(key);
    }
    account.setRecentOutfits(recentOutfits(recent, added));
  }, [account, result]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  useEffect(() => {
    if (!context) return;
    const personalization = readPersonalization();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), modelRequestTimeoutMs);
    let active = true;
    void account.run(() => recommendOutfits(account.session, snapshot, anchorId, controller.signal,
      style ? { ...context, style } : context, { season: context.weather ? undefined : season, personalization }), data => {
      if (!active) return;
      if (data.status === 'stale') onStale();
      else setResult({ style, data });
    }).catch(() => {
      if (active) setResult({ style, data: { status: 'failed' } });
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [account, snapshot, anchorId, context, season, onStale, style]);

  return (
    <View style={styles.page} accessibilityViewIsModal>
      <View style={styles.content}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.back}>
          <Text style={styles.link}>Dolaba dön</Text>
        </Pressable>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          <View>
            <Text accessibilityRole="header" style={styles.title}>Kombin önerileri</Text>
            <Text style={styles.caption}>{anchor ? `Seçilen parça · ${anchor.name}` : 'Tüm dolap'}</Text>
            {style && <Text style={styles.caption}>Stil · {styleNames[style]}</Text>}
            {context?.event && <Text style={styles.caption}>Etkinlik · {eventNames[context.event]}</Text>}
            {context && !context.weather && season && <Text style={styles.caption}>Mevsim · {featureNames.seasons[season]}</Text>}
          </View>
          {(!context || province) && <View>
            {!context && <Text style={styles.heading}>Hava durumu (isteğe bağlı)</Text>}
            {province && (
              <Text accessibilityLiveRegion="polite" style={styles.caption}>
                {province.name} · {weather ? `${weather.tempC} °C · ${weather.rain ? 'Yağışlı' : 'Yağış yok'}`
                  : loadingWeather ? 'Hava durumu alınıyor…' : 'Hava durumu alınamadı. Önerilerde hava bilgisi kullanılmayacak.'}
              </Text>
            )}
            {!context && (
              <View style={styles.events}>
                <Pressable accessibilityRole="button" style={styles.back}
                  onPress={() => setQuery(query === undefined ? '' : undefined)}>
                  <Text style={styles.link}>{query !== undefined ? 'Kapat' : province ? 'İli değiştir' : 'İl seç'}</Text>
                </Pressable>
                {province && <Pressable accessibilityRole="button" style={styles.back} onPress={() => {
                  setProvince(undefined);
                  setWeather(undefined);
                  setQuery(undefined);
                }}>
                  <Text style={styles.link}>İli kaldır</Text>
                </Pressable>}
              </View>
            )}
            {!context && query !== undefined && (
              <View style={styles.card}>
                <TextInput accessibilityLabel="İl ara" placeholder="İl ara" placeholderTextColor={palette.muted} style={styles.search}
                  value={query} onChangeText={setQuery} autoFocus />
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
                  {provinceOptions.filter(p => p.name.toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr')))
                    .map(p => (
                      <Pressable key={p.id} accessibilityRole="button" style={styles.back} onPress={() => {
                        if (province !== p) setWeather(undefined);
                        setProvince(p);
                        setQuery(undefined);
                      }}>
                        <Text style={styles.link}>{p.name}</Text>
                      </Pressable>
                    ))}
                </ScrollView>
              </View>
            )}
          </View>}
          {!context && !weather && !loadingWeather && query === undefined && (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>Mevsim (isteğe bağlı)</Text>
              <View style={styles.events}>
                {(Object.keys(featureNames.seasons) as Season[]).map(value => (
                  <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: season === value }}
                    style={[styles.event, season === value && styles.button]}
                    onPress={() => setSeason(season === value ? undefined : value)}>
                    <Text style={season === value ? styles.label : styles.link}>{featureNames.seasons[value]}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          {!context && (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>Kombini nerede giyeceksin?</Text>
              <View style={styles.events}>
                {(Object.keys(eventNames) as EventKind[]).map(event => (
                  <Pressable key={event} accessibilityRole="button" style={styles.event}
                    disabled={loadingWeather} onPress={() => start(event)}>
                    <Text style={styles.link}>{eventNames[event]}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable accessibilityRole="button" style={styles.button} disabled={loadingWeather} onPress={() => start()}>
                <Text style={styles.label}>Seçmeden devam et</Text>
              </Pressable>
            </View>
          )}
          <View style={styles.preference}>
            <View style={{ flex: 1 }}>
              <Text style={styles.body}>Favori benzerliğini göster</Text>
              <Text style={styles.caption}>Bu oturumda favori benzerliği ve yenilik puanlarını cihazında hesaplayıp sıralama için sunucuya göndeririz.</Text>
            </View>
            <Switch accessibilityRole="switch" accessibilityLabel="Favori benzerliğini göster"
              value={favorites.personalized} onValueChange={enabled => {
                if (!enabled) shown.current.clear();
                favorites.setPersonalized(enabled);
              }} />
          </View>
          {context && !result && (
            <View style={styles.card}>
              <ActivityIndicator color={palette.primary} />
              <Text accessibilityLiveRegion="polite" style={styles.body}>Kombinlerin hazırlanıyor…</Text>
            </View>
          )}
          {result && 'outfits' in result && result.status !== 'ready' && (
            <View style={styles.notice}>
              <Text accessibilityLiveRegion="polite" style={styles.heading}>Temel öneri</Text>
              <Text style={styles.body}>{result.status === 'rate_limited'
                ? 'Saatlik öneri sınırına ulaştın. Daha sonra tekrar dene.'
                : context?.weather ? 'Kombinleri cihazında sıralarken hava durumuna öncelik verdik.'
                : season ? 'Kombinleri cihazında sıralarken seçtiğin mevsime öncelik verdik.'
                : 'Kombinleri cihazında seçimlerine ve parçaların uyumuna göre sıraladık.'}</Text>
              <Pressable accessibilityRole="button" style={styles.retry} onPress={retry}>
                <Text style={styles.link}>Tekrar dene</Text>
              </Pressable>
            </View>
          )}
          {result && 'outfits' in result && !!favorites.error && (
            <View style={styles.notice}>
              <Text accessibilityRole="alert" style={styles.body}>{favorites.error}</Text>
              {!favorites.items && (
                <Pressable accessibilityRole="button" style={styles.retry} onPress={favorites.refresh}>
                  <Text style={styles.link}>Favorileri yenile</Text>
                </Pressable>
              )}
            </View>
          )}
          {result && 'outfits' in result && result.outfits.map(({ code, garments, reason }, index) => {
            const saved = favorites.items?.find(item => item.garments.length === garments.length &&
              item.garments.every(piece => garments.some(other => other.id === piece.id)));
            return (
              <View key={code} testID={`outfit-${index + 1}`} style={styles.card}>
                <Text accessibilityRole="header" style={styles.heading}>{index + 1}. kombin</Text>
                <OutfitPieces account={account} garments={garments} />
                <Text style={styles.body}>{reason}</Text>
                {favorites.personalized && (
                  <Text style={styles.caption}>Favori benzerliği · {favoriteScore(garments, favoriteOutfits)}/100</Text>
                )}
                {favorites.items && (
                  <Pressable accessibilityRole="button" style={styles.button} disabled={favorites.loading || favorites.saving}
                    onPress={() => void favorites.toggle(garments, saved)}>
                    <Text style={styles.label}>{saved ? 'Favoriden çıkar' : 'Favoriye ekle'}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
          {result?.status === 'missing' && (
            <View style={styles.card}>
              <Text style={styles.body}>{missingMessage(result.missing, anchor?.category)}</Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={onAdd}>
                <Text style={styles.label}>Parça ekle</Text>
              </Pressable>
            </View>
          )}
          {result?.status === 'failed' && (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.body}>Kombin önerileri alınamadı.</Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={retry}>
                <Text style={styles.label}>Tekrar dene</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', alignItems: 'center', paddingTop: 48 },
  content: { flex: 1, width: '100%', maxWidth: 600, paddingHorizontal: 16 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  search: { minHeight: 44, borderBottomWidth: 1, borderColor: palette.line, color: palette.ink, fontSize: 17 },
  link: { fontSize: 16, fontFamily: font.label, color: palette.primary },
  list: { gap: 18, paddingBottom: 48 },
  events: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  event: { flexBasis: '45%', flexGrow: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.low, borderRadius: 12 },
  preference: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: font.display, fontSize: 34, color: palette.ink },
  caption: { fontFamily: font.body, color: palette.muted, fontSize: 16, marginTop: 6 },
  card: { backgroundColor: palette.white, borderRadius: 16, padding: 16, borderColor: palette.container, borderWidth: 1, gap: 16 },
  heading: { color: palette.primary, fontSize: 18, fontFamily: font.label },
  notice: { backgroundColor: palette.container, borderRadius: 16, padding: 16, paddingBottom: 4, gap: 6 },
  retry: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  body: { fontFamily: font.body, color: palette.ink, fontSize: 17, lineHeight: 24 },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: palette.primary },
  label: { color: palette.white, fontSize: 16, fontFamily: font.label },
});
