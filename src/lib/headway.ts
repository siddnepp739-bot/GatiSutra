import { haversineMeters, type LatLngTuple } from "@/lib/network";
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
 * Gap is straight-line between the two buses, always non-negative.
 */
export function detectBunching(buses: BusSnapshot[]): BunchedPair[] {
  const pairs: BunchedPair[] = [];

  for (const dir of [0, 1] as const) {
    const group = buses.filter((b) => b.direction === dir);

    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]!;
        const b = group[j]!;
        const gapMeters = Math.round(
          Math.abs(
            haversineMeters([a.lat, a.lng], [b.lat, b.lng] as LatLngTuple),
          ),
        );

        const faster = a.speedKph >= b.speedKph ? a : b;
        const slower = faster === a ? b : a;
        const slowerSpeedMps = slower.speedKph / 3.6;
        const headwayMin =
          slowerSpeedMps > 0
            ? Math.abs(gapMeters / slowerSpeedMps / 60)
            : Infinity;
        const closingIn = !slower.isHolding && faster.speedKph > slower.speedKph * 1.05;

        const isBunched =
          gapMeters < GAP_THRESHOLD_M ||
          (closingIn && headwayMin < HEADWAY_THRESHOLD_MIN);

        if (isBunched) {
          pairs.push({
            leaderId: faster.id,
            trailerId: slower.id,
            gapMeters,
            headwayMin: Number.isFinite(headwayMin)
              ? headwayMin
              : Math.abs(gapMeters / (FALLBACK_SPEED_KPH / 3.6) / 60),
            holdStopName: slower.nearestStop.name,
            trailerHolding: slower.isHolding,
            trailerHoldRemaining: slower.holdRemainingSec,
          });
        }
      }
    }
  }

  return pairs;
}
