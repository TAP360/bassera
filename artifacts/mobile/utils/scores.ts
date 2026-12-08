/**
 * The financial-profile API sends only the scores it has computed, and may send
 * `null` for the rest, so every number has to be checked before it reaches a gauge.
 */
export function finiteScore(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** `+5` / `-5` / `0`, for a 30-day score change. */
export function formatDelta(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}
