import { getCategoryById } from '@/constants/categories';

const FALLBACK_COLORS = ['#2E3192', '#92278F', '#F37021', '#22C55E', '#0EA5E9', '#F59E0B'];

const humanize = (id: string) => id.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/**
 * Icon/colour/label for a backend category id (e.g. "food", "groceries").
 * `label` is a translation key: pass it through t(). Unknown ids fall back to a
 * humanized key (so ar.ts can still translate them) and a palette colour by index.
 */
export function getCategoryDisplay(id: string, index = 0) {
  const known = getCategoryById(id);
  return {
    label: known?.label ?? humanize(id),
    icon: known?.icon ?? 'tag',
    color: known?.color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length],
  };
}
