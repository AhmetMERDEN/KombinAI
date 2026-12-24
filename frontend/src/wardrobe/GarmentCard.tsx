import { font, palette } from '../theme';
import { fromByteArray } from 'base64-js';
import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Garment } from '../../../backend/supabase/functions/_shared/domain';
import type { Account } from '../../session';
import { categoryNames, colorNames } from './GarmentEditor';

export type Selection = { item: Garment; uri?: string };

export function OutfitPieces({ account, garments }: { account: Account; garments: Garment[] }) {
  return (
    <View style={styles.pieces}>
      {garments.map(item => (
        <View key={item.photoPath} style={{ width: garments.length > 2 ? '31%' : '48%' }}>
          <GarmentCard account={account} item={item} />
        </View>
      ))}
    </View>
  );
}

export function GarmentCard({ account, item, setSelected, compact, photoOnly }: {
  account: Account; item: Garment; compact?: boolean; photoOnly?: boolean; setSelected?: Dispatch<SetStateAction<Selection | undefined>>;
}) {
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void account.loadPhoto(item.photoPath, bytes => {
      if (!active) return;
      const source = 'data:image/jpeg;base64,' + fromByteArray(bytes);
      setFailed(false);
      setUri(source);
      setSelected?.(current => current?.item === item ? { item, uri: source } : current);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [account, item, setSelected]);

  const content = (
    <>
      <View style={[styles.photo, photoOnly ? styles.tile : compact ? styles.thumbnail : setSelected ? styles.portrait : styles.square]}>
        {failed ? <Text style={styles.caption}>Fotoğraf yüklenemedi</Text>
          : uri ? <Image source={{ uri }} resizeMode="contain" accessibilityLabel={`${item.name} fotoğrafı`}
              style={StyleSheet.absoluteFill} onError={() => {
                account.invalidatePhoto(item.photoPath);
                setFailed(true);
              }} />
          : <ActivityIndicator color={palette.primary} accessibilityLabel="Fotoğraf yükleniyor" />}
      </View>
      {!photoOnly && <View style={setSelected ? styles.details : styles.summary}>
        <Text numberOfLines={1} style={setSelected ? styles.name : styles.outfitName}>{item.name}</Text>
        {setSelected && (
          <Text numberOfLines={1} style={styles.caption}>{categoryNames[item.category]} · {colorNames[item.color] ?? item.color}</Text>
        )}
      </View>}
    </>
  );
  if (!setSelected) return <>{content}</>;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.name}
      accessibilityHint="Parça ayrıntılarını açar" onPress={() => setSelected({ item, uri: failed ? undefined : uri })}
      style={({ pressed }) => [styles.card, compact && styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pieces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: '3%', rowGap: 12 },
  card: { borderRadius: 16, overflow: 'hidden', backgroundColor: palette.low },
  pressed: { opacity: 0.7 },
  photo: { borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: palette.low },
  square: { aspectRatio: 1 },
  portrait: { aspectRatio: 3 / 4 },
  thumbnail: { width: 88, height: 88 },
  tile: { width: '100%', height: '100%', borderRadius: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  details: { flexShrink: 1, padding: 10, gap: 5 },
  name: { color: palette.ink, fontSize: 14, fontFamily: font.label },
  caption: { fontFamily: font.body, color: palette.muted, fontSize: 12 },
  summary: { paddingTop: 8 },
  outfitName: { color: palette.ink, fontSize: 14, fontFamily: font.label, textAlign: 'center' },
});
