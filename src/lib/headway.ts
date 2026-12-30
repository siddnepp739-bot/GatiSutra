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

const GAP_THRESHOLD_M = 280;
const HEADWAY_THRESHOLD_MIN = 0.9;
const FALLBACK_SPEED_KPH = 30;

/**
 * Detect bunching between consecutive buses traveling in the same direction.
 * Respects direction (-1 travels toward distance 0, so smaller distance is ahead).
 */
export function detectBunching(buses: BusSnapshot[]): BunchedPair[] {
  const pairs: BunchedPair[] = [];

  for (const dir of [1, -1] as const) {
    const group = buses
      .filter((b) => b.direction === dir)
      .sort((a, b) => (dir === 1 ? a.distance - b.distance : b.distance - a.distance));

    for (let i = 1; i < group.length; i++) {
      const leader = group[i - 1];
      const trailer = group[i];

      const gapMeters = Math.abs(leader.distance - trailer.distance);
      const leaderSpeedMps = leader.speedKph / 3.6;
      const headwayMin =
        leaderSpeedMps > 0 ? gapMeters / leaderSpeedMps / 60 : Infinity;

      const closingIn =
        !trailer.isHolding && trailer.speedKph > leader.speedKph * 1.05;

      const isBunched =
        gapMeters < GAP_THRESHOLD_M ||
        (closingIn && headwayMin < HEADWAY_THRESHOLD_MIN);

      if (isBunched) {
        pairs.push({
          leaderId: leader.id,
          trailerId: trailer.id,
          gapMeters,
          headwayMin: Number.isFinite(headwayMin)
            ? headwayMin
            : gapMeters / (FALLBACK_SPEED_KPH / 3.6) / 60,
          holdStopName: trailer.nearestStop.name,
          trailerHolding: trailer.isHolding,
          trailerHoldRemaining: trailer.holdRemaining,
        });
      }
    }
  }

  return pairs;
}