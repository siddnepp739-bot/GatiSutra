import { ALL_STOPS, NETWORK_ROUTES, haversineMeters, type LatLngTuple } from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";

export interface BunchedPair {
  routeId: string;
  direction: 0 | 1;
  leaderId: number;
  trailerId: number;
  gapMeters: number;
  thresholdMeters: number;
  holdStopName: string;
}

export function detectBunching(
  buses: BusSnapshot[],
  thresholdMeters = 650,
): BunchedPair[] {
  const buckets = new Map<string, BusSnapshot[]>();

  for (const bus of buses) {
    if (bus.isHolding) continue;
    const key = `${bus.routeId}::${bus.direction}`;
    const list = buckets.get(key) ?? [];
    list.push(bus);
    buckets.set(key, list);
  }

  const pairs: BunchedPair[] = [];

  for (const [key, group] of buckets.entries()) {
    if (group.length < 2) continue;
    const [routeId, dirRaw] = key.split("::");
    const direction = (Number(dirRaw) === 1 ? 1 : 0) as 0 | 1;

    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]!;
        const b = group[j]!;
        const gapMeters = Math.round(
          haversineMeters([a.lat, a.lng], [b.lat, b.lng]),
        );
        if (gapMeters >= thresholdMeters) continue;

        // Which bus is in front, judged by a's heading
        const h = (a.headingDeg * Math.PI) / 180;
        const bIsAhead =
          (b.lat - a.lat) * Math.cos(h) +
            (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180) * Math.sin(h) >
          0;
        const leader = bIsAhead ? b : a;
        const trailer = bIsAhead ? a : b;

        pairs.push({
          routeId: routeId ?? "ROUTE",
          direction,
          leaderId: leader.id,
          trailerId: trailer.id,
          gapMeters,
          thresholdMeters,
          holdStopName: trailer.nearestStop.name,
        });
      }
    }
  }

  return pairs;
}