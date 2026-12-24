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

export function GarmentCard({ account, item, setSelected }: {
  account: Account; item: Garment; setSelected?: Dispatch<SetStateAction<Selection | undefined>>;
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
      <View style={styles.photo}>
        {failed ? <Text style={styles.caption}>Fotoğraf yüklenemedi</Text>
          : uri ? <Image source={{ uri }} resizeMode="contain" accessibilityLabel={`${item.name} fotoğrafı`}
              style={StyleSheet.absoluteFill} onError={() => {
                account.invalidatePhoto(item.photoPath);
                setFailed(true);
              }} />
          : <ActivityIndicator color="#344E41" accessibilityLabel="Fotoğraf yükleniyor" />}
      </View>
      <View style={setSelected ? styles.details : styles.summary}>
        <Text numberOfLines={1} style={setSelected ? styles.name : styles.outfitName}>{item.name}</Text>
        {setSelected && (
          <Text numberOfLines={1} style={styles.caption}>{categoryNames[item.category]} · {colorNames[item.color] ?? item.color}</Text>
        )}
      </View>
    </>
  );
  if (!setSelected) return <View>{content}</View>;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.name}
      accessibilityHint="Parça ayrıntılarını açar" onPress={() => setSelected({ item, uri: failed ? undefined : uri })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pieces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: '3%', rowGap: 12 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: '#DEDFD7', overflow: 'hidden', backgroundColor: '#FFFFFF' },
  pressed: { opacity: 0.7 },
  photo: { borderRadius: 12, overflow: 'hidden', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFEFE9' },
  details: { padding: 12, gap: 5 },
  name: { color: '#20241F', fontSize: 16, fontWeight: '600' },
  caption: { color: '#58665C', fontSize: 14 },
  summary: { paddingTop: 8 },
  outfitName: { color: '#20241F', fontSize: 14, fontWeight: '500', textAlign: 'center' },
});
