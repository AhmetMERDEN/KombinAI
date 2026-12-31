import type { CameraView } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { categories, type Category } from '../../../backend/supabase/functions/_shared/domain';
import { font, palette } from '../theme';
import { guide, type CaptureMode } from './captureGuide';
import { categoryNames } from './GarmentEditor';
import { chooseTemplate, isValidFrame } from './liveCategory';
import { assess, hintIcon, measure } from './liveQuality';
import { releaseCapture } from './photoPicker';
import { studioFrames } from './studioFrames';

const outlines = {
  general: 'M20 10 H80 Q90 10 90 20 V120 Q90 130 80 130 H20 Q10 130 10 120 V20 Q10 10 20 10 Z',
  top: 'M39 30 Q50 48 61 30 L78 36 L96 57 L80 70 L73 62 V110 H27 V62 L20 70 L4 57 L22 36 Z',
  bottom: 'M28 10 H72 L79 130 H56 L50 53 L44 130 H21 Z',
  one_piece: 'M39 10 Q50 28 61 10 L76 17 L64 56 L89 127 Q50 134 11 127 L36 56 L24 17 Z',
  outerwear: 'M40 14 L44 8 H56 L60 14 L78 21 L95 101 L80 104 L71 60 L75 125 H25 L29 60 L20 104 L5 101 L22 21 Z M40 14 L50 40 L60 14 M50 40 V125',
};

const maxFrameAge = 500;

function useTilt() {
  const [tilt, setTilt] = useState<number | null>(null);
  useEffect(() => {
    let stopped = false;
    let subscription: { remove(): void } | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    async function listen() {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- tolerate missing native sensors
        const { Accelerometer }: typeof import('expo-sensors') = require('expo-sensors');
        if (!await Accelerometer.isAvailableAsync() || stopped) return;
        Accelerometer.setUpdateInterval(200);
        subscription = Accelerometer.addListener(({ x, y, z }) => {
          if (stopped) return;
          clearTimeout(timeout);
          const magnitude = Math.hypot(x, y, z);
          // Reject invalid samples and strong motion instead of treating them as gravity.
          setTilt(Math.abs(magnitude - 1) <= 0.2
            ? Math.round(Math.atan2(Math.hypot(x, y), Math.abs(z)) * 180 / Math.PI)
            : null);
          timeout = setTimeout(() => setTilt(null), 1000);
        });
      } catch {
        // Sensor support is optional in older builds.
      }
    }
    void listen();
    return () => {
      stopped = true;
      clearTimeout(timeout);
      subscription?.remove();
    };
  }, []);
  return tilt;
}

type Quality = ReturnType<typeof measure>;

function CaptureGuide({ mode, category, quality }: {
  mode: CaptureMode; category: Category | null; quality: Quality | null | undefined;
}) {
  const tilt = useTilt();
  const { template, aligned } = guide(mode, category, tilt);
  const flat = mode === 'flat';
  const manualHint = tilt === null ? 'Kıyafetin tamamını çerçeveye alın'
    : aligned ? (flat ? 'Telefon yatay' : 'Telefon dik')
    : (flat ? 'Telefonu yatay tutun' : 'Telefonu dik tutun');
  // Undefined selects the manual guide. Null means automatic sampling has no fresh result.
  const live = quality === undefined ? null : assess({
    fresh: !!quality, light: !!quality?.light, sharp: !!quality?.sharp,
    still: !!quality?.still, single: !!quality?.single, full: !!quality?.full,
    aligned: aligned && !!quality?.centered, stable: !!category,
  });
  const hint = live?.hint === 'Çerçeveyi hizalayın' && quality?.centered
    ? (tilt === null ? 'Eğim verisi bekleniyor' : manualHint)
    : live?.hint ?? manualHint;
  const icon = live ? hintIcon(live.hint) : tilt === null ? '⊞' : aligned ? '✓' : flat ? '↔' : '↕';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.frame}>
        <Svg width="100%" height="100%" viewBox="0 0 100 140" fill="none" strokeLinejoin="round">
          <Path d={outlines[template]} stroke="#0008" strokeWidth={1.6} />
          <Path d={outlines[template]} stroke={palette.white} strokeWidth={0.8} strokeDasharray="3 2" />
        </Svg>
      </View>
      <View style={styles.hint}>
        <Text style={styles.text} accessible={false}>{icon}</Text>
        <Text style={styles.text} accessibilityLiveRegion="polite">{hint}</Text>
      </View>
    </View>
  );
}

type Props = {
  onCapture: (uri: string, mode: CaptureMode) => void;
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
  const [mode, setMode] = useState<CaptureMode>('flat');
  const [manual, setManual] = useState<Category | 'general' | null>(studioFrames ? null : 'general');
  const [stable, setStable] = useState<Category | null>(null);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [autoSession, setAutoSession] = useState(0);
  const [sampleCount, setSampleCount] = useState<number | null>(null);
  const benchmarkWindow = useRef({ deadline: 0, count: 0 });
  const category = manual === 'general' ? null : chooseTemplate(manual, stable);
  const [choosing, setChoosing] = useState(false);

  // Count committed guide updates, excluding expired frames and sensor-only renders.
  useEffect(() => {
    const window = benchmarkWindow.current;
    if (quality && Date.now() < window.deadline) window.count++;
  }, [quality]);

  useEffect(() => {
    const frames = studioFrames;
    if (!frames || !ready || manual !== null) return;
    const benchmark = __DEV__ && process.env.EXPO_PUBLIC_STUDIO_BENCHMARK === 'true';
    const window = { deadline: benchmark ? Date.now() + 60000 : 0, count: 0 };
    benchmarkWindow.current = window;
    const report = benchmark ? setTimeout(() => setSampleCount(window.count), 60000) : undefined;
    let stopped = false;
    let previous: Category | null = null;
    let previousGrid: number[] | null = null;
    let slow = 0;
    let timer: ReturnType<typeof setTimeout>;
    let watchdog: ReturnType<typeof setTimeout>;
    let matches = 0;
    let lastResult = 0;
    let expiry: ReturnType<typeof setTimeout>;
    function accept(grid: number[] | null) {
      clearTimeout(expiry);
      const now = Date.now();
      const recent = now - lastResult <= maxFrameAge;
      const result = grid ? measure(grid, recent ? previousGrid : null) : null;
      previousGrid = grid;
      setQuality(result);
      const value = result?.category ?? null;
      matches = value && previous === value && recent ? matches + 1 : 1;
      lastResult = now;
      previous = value;
      setStable(matches >= 3 ? value : null);
      if (grid) expiry = setTimeout(() => accept(null), maxFrameAge + 1);
    }
    function fallback() {
      if (stopped || taking.current || !active.current) return;
      accept(null);
      setManual('general');
    }
    async function sample() {
      if (!frames || !camera.current || !active.current || taking.current) return;
      const start = Date.now();
      watchdog = setTimeout(fallback, 2000);
      const grid = await frames.sample(camera.current).catch(() => null);
      clearTimeout(watchdog);
      if (stopped || !active.current || taking.current) return;
      const now = Date.now();
      const fresh = grid && now - start <= maxFrameAge && isValidFrame(grid) ? grid : null;
      accept(fresh);
      const elapsed = Date.now() - start;
      slow = !fresh || elapsed > 300 ? slow + 1 : 0;
      if (slow >= 8) return fallback();
      const interval = slow >= 3 ? 450 : 250;
      timer = setTimeout(() => void sample(), Math.max(0, interval - elapsed));
    }
    void sample();
    return () => {
      stopped = true;
      clearTimeout(report);
      clearTimeout(expiry);
      clearTimeout(timer);
      clearTimeout(watchdog);
      frames.stop();
    };
  }, [ready, mode, manual, autoSession]);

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
      finish(() => onCapture(photo.uri, mode));
    } catch {
      finish(onUnavailable);
    }
  }

  return (
    <View style={styles.page}>
      <View style={styles.toolbar}>
        {(['flat', 'hanger'] as const).map(option => (
          <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: mode === option }}
            style={[styles.choice, mode === option && styles.selected]} onPress={() => {
              if (mode !== option) {
                setQuality(null);
                setStable(null);
                setSampleCount(null);
              }
              setMode(option);
            }}>
            <Text style={styles.text}>{option === 'flat' ? 'Düz zemin' : 'Askı'}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosing }}
          style={styles.choice} onPress={() => setChoosing(value => !value)}>
          <Text style={styles.text}>{category ? categoryNames[category] : 'Kategori seç'}</Text>
        </Pressable>
      </View>
      <View style={styles.preview}>
        {Camera && <Camera ref={camera} style={StyleSheet.absoluteFill} facing="back"
          onCameraReady={() => setReady(true)} onMountError={() => finish(onUnavailable)} />}
        {ready && <CaptureGuide mode={mode} category={category}
          quality={manual === null ? quality : undefined} />}
        {sampleCount !== null && <View style={styles.hint}>
          <Text style={styles.text}>60 sn · {sampleCount} kare</Text>
        </View>}
        {choosing && (
          <ScrollView style={styles.menu}>
            {[...(studioFrames ? [null] : []), 'general' as const, ...categories].map(option => (
              <Pressable key={option ?? 'auto'} accessibilityRole="button"
                accessibilityState={{ selected: manual === option }}
                style={[styles.choice, manual === option && styles.selected]}
                onPress={() => {
                  if (option === null) setAutoSession(session => session + 1);
                  setQuality(null);
                  setStable(null);
                  setSampleCount(null);
                  setManual(option);
                  setChoosing(false);
                }}>
                <Text style={styles.text}>{option === null ? 'Otomatik' :
                  option === 'general' ? 'Genel çerçeve' : categoryNames[option]}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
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
  toolbar: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 54, paddingBottom: 10, gap: 6 },
  choice: { flexGrow: 1, minHeight: 46, paddingHorizontal: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: palette.accent },
  text: { fontFamily: font.label, fontSize: 15, color: palette.white, flexShrink: 1 },
  menu: { position: 'absolute', right: 12, top: 0, maxHeight: '100%', minWidth: 160, backgroundColor: palette.ink, borderRadius: 12 },
  frame: { flex: 1, padding: 12 },
  hint: { alignSelf: 'center', flexDirection: 'row', gap: 8, margin: 12, padding: 12, borderRadius: 18, backgroundColor: '#000C' },
  controls: { flexDirection: 'row', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 16 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, borderRadius: 16, backgroundColor: palette.white },
  label: { fontFamily: font.label, fontSize: 18, color: palette.primary },
  disabled: { opacity: 0.5 },
});
