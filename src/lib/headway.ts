import type { BusSnapshot } from "./simulation";

export interface BunchedPair {
  /** Bus ahead along the shared direction of travel. */
  leaderId: number;
  /** Bus behind; the one recommended to hold. */
  trailerId: number;
  gapMeters: number;
  headwayMin: number;
  /** Where the trailing bus should be held (its nearest stop). */
  holdStopName: string;
  trailerHolding: boolean;
  trailerHoldRemaining: number;
}

const GAP_THRESHOLD_M = 350;
const HEADWAY_THRESHOLD_MIN = 1.2;
const FALLBACK_SPEED_KPH = 30;

/**
 * Detect bunching between consecutive buses traveling in the same direction.
 * Gap is always non-negative (absolute distance along the route). A pair is
 * bunched when the gap is under 600 m, or the time headway (gap / leader speed)
 * falls under 2 minutes while the trailing bus is closing in.
 */
export function detectBunching(buses: BusSnapshot[]): BunchedPair[] {
  const pairs: BunchedPair[] = [];
  for (const dir of [1, -1]) {
    const group = buses
      .filter((b) => b.direction === dir)
      .sort((a, b) => a.distance - b.distance);
    for (let i = 1; i < group.length; i++) {
      const ahead = group[i - 1];
      const behind = group[i];
      const gapMeters = Math.abs(behind.distance - ahead.distance);
      const aheadSpeedMps = ahead.speedKph / 3.6;
      const headwayMin =
        aheadSpeedMps > 0
          ? Math.abs(gapMeters / aheadSpeedMps / 60)
          : Infinity;
      const closing = behind.speedKph > ahead.speedKph;
      const bunched =
        (gapMeters >= 0 && gapMeters < GAP_THRESHOLD_M) ||
        (closing && headwayMin < HEADWAY_THRESHOLD_MIN);
      if (bunched) {
        pairs.push({
          leaderId: ahead.id,
          trailerId: behind.id,
          gapMeters,
          headwayMin: Number.isFinite(headwayMin)
            ? headwayMin
            : Math.abs(gapMeters / (FALLBACK_SPEED_KPH / 3.6) / 60),
          holdStopName: behind.nearestStop.name,
          trailerHolding: behind.isHolding,
          trailerHoldRemaining: behind.holdRemaining,
        });
      }
    }
  }
  return pairs;
}
