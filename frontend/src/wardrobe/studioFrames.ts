import { requireOptionalNativeModule } from 'expo';
import type { CameraView } from 'expo-camera';
import { findNodeHandle } from 'react-native';

const native = process.env.EXPO_PUBLIC_LIVE_CATEGORY === 'true'
  ? requireOptionalNativeModule<{
      sample(tag: number): Promise<number[] | null>;
      stop(): Promise<void>;
    }>('StudioFrames')
  : null;

export const studioFrames = native && {
  async sample(camera: CameraView) {
    const tag = findNodeHandle(camera);
    return tag == null ? null : native.sample(tag);
  },
  stop: () => void native.stop().catch(() => undefined),
};
