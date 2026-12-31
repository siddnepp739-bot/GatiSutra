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
        if (a.routeId !== b.routeId) continue;
        const gapMeters = Math.round(
          Math.abs(
            haversineMeters([a.lat, a.lng], [b.lat, b.lng] as LatLngTuple),
          ),
        );

        // Which bus is in front, judged by a's heading
        const h = (a.headingDeg * Math.PI) / 180;
        const bIsAhead =
          (b.lat - a.lat) * Math.cos(h) +
            (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180) * Math.sin(h) >
          0;
        const leader = bIsAhead ? b : a;
        const trailer = bIsAhead ? a : b;

        const trailerSpeedMps = trailer.speedKph / 3.6;
        const headwayMin =
          trailerSpeedMps > 0 ? gapMeters / trailerSpeedMps / 60 : Infinity;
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
              : Math.abs(gapMeters / (FALLBACK_SPEED_KPH / 3.6) / 60),
            holdStopName: trailer.nearestStop.name,
            trailerHolding: trailer.isHolding,
            trailerHoldRemaining: trailer.holdRemainingSec,
          });
        }
      }
    }
  }

  return pairs;
}