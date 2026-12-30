import type { CameraView } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { font, palette } from '../theme';
import { releaseCapture } from './photoPicker';

type Props = {
  onCapture: (uri: string) => void;
  onCancel: () => void;
  onUnavailable?: () => void;
};

export function StudioCamera({ onCapture, onCancel, onUnavailable = onCancel }: Props) {
  const [Camera] = useState(() => {
    // Older native builds can lack ExpoCamera entirely.
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- catch missing native modules before rendering
      const module: typeof import('expo-camera') = require('expo-camera');
      return module.CameraView;
    } catch {
      return undefined;
    }
  });
  const camera = useRef<CameraView>(null);
  const active = useRef(true);
  const taking = useRef(false);
  const [ready, setReady] = useState(false);

  function finish(action: () => void) {
    if (!active.current) return;
    active.current = false;
    action();
  }

  useEffect(() => {
    active.current = true;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') finish(onCancel);
    });
    if (!Camera) finish(onUnavailable);
    return () => {
      active.current = false;
      subscription.remove();
    };
  }, [Camera, onCancel, onUnavailable]);

  useEffect(() => {
    if (ready) return;
    const timeout = setTimeout(() => finish(onUnavailable), 10000);
    return () => clearTimeout(timeout);
  }, [ready, onUnavailable]);

  async function capture() {
    if (!ready || !camera.current || taking.current || !active.current) return;
    taking.current = true;
    try {
      const photo = await camera.current.takePictureAsync({ exif: false });
      if (!photo?.uri) return finish(onUnavailable);
      if (!active.current) return releaseCapture(photo.uri);
      finish(() => onCapture(photo.uri));
    } catch {
      finish(onUnavailable);
    }
  }

  return (
    <View style={styles.page}>
      {Camera && <Camera ref={camera} style={styles.preview} facing="back"
        onCameraReady={() => setReady(true)} onMountError={() => finish(onUnavailable)} />}
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => finish(onCancel)}>
          <Text style={styles.label}>Vazgeç</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.button, !ready && styles.disabled]}
          disabled={!ready} onPress={() => void capture()}>
          <Text style={styles.label}>Çek</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.ink },
  preview: { flex: 1 },
  controls: { flexDirection: 'row', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 16 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, borderRadius: 16, backgroundColor: palette.white },
  label: { fontFamily: font.label, fontSize: 18, color: palette.primary },
  disabled: { opacity: 0.5 },
});
