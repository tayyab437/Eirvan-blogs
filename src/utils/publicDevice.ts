import type { AdDeviceCategory } from '../types/advertising';

export function getDeviceCategoryFromWidth(widthPx: number): AdDeviceCategory {
  if (!Number.isFinite(widthPx) || widthPx < 768) return 'mobile';
  if (widthPx < 1024) return 'tablet';
  return 'desktop';
}
