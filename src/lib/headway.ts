import {
  ALL_STOPS,
  NETWORK_ROUTES,
  haversineMeters,
  type LatLngTuple,
} from "@/lib/network";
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

function distanceAlongPolyline(
  line: LatLngTuple[],
  point: LatLngTuple,
): number {
  if (line.length === 0) return 0;

  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < line.length; i++) {
    const d = haversineMeters(point, line[i]!);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  let cumulative = 0;
  for (let i = 0; i < bestIdx; i++) {
    cumulative += haversineMeters(line[i]!, line[i + 1]!);
  }
  return cumulative;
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
    const route = NETWORK_ROUTES.find((r) => r.id === routeId);
    if (!route || route.polyline.length < 2) continue;

    const line: LatLngTuple[] =
      direction === 1
        ? (route.polyline as LatLngTuple[])
        : ([...route.polyline].reverse() as LatLngTuple[]);

    const ranked = group
      .map((bus) => ({
        bus,
        progressM: distanceAlongPolyline(line, [bus.lat, bus.lng]),
      }))
      .sort((a, b) => b.progressM - a.progressM);

    for (let i = 0; i < ranked.length - 1; i++) {
      const leader = ranked[i]!;
      const trailer = ranked[i + 1]!;
      if (leader.bus.id === trailer.bus.id) continue;

      const gapMeters = Math.round(leader.progressM - trailer.progressM);
      if (gapMeters >= 0 && gapMeters < thresholdMeters) {
        const holdStop =
          ALL_STOPS.find((s) => s.id === trailer.bus.nearestStop.id) ??
          ALL_STOPS[0];

        pairs.push({
          routeId: route.id,
          direction,
          leaderId: leader.bus.id,
          trailerId: trailer.bus.id,
          gapMeters,
          thresholdMeters,
          holdStopName: holdStop?.name ?? trailer.bus.nearestStop.name,
        });
      }
    }
  }

  return pairs;
}