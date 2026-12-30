import type { Category } from '../../../backend/supabase/functions/_shared/domain';

export type CaptureMode = 'flat' | 'hanger';

// Degrees from horizontal. A missing reading never confirms alignment.
export function guide(mode: CaptureMode, category: Category | null, tilt: number | null) {
  const template = !category || category === 'footwear' || category === 'accessory'
    ? 'general' as const : category;
  const target = mode === 'flat' ? 0 : 90;
  return { template, aligned: tilt !== null && Math.abs(tilt - target) <= 5 };
}
