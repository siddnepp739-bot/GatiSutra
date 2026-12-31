import {
  ALL_STOPS,
  NETWORK_ROUTES,
  findNearestStop,
  haversineMeters,
  type LatLngTuple,
} from "@/lib/network";

export type ConditionId = "normal" | "peak" | "rain";

export interface ConditionConfig {
  id: ConditionId;
  label: string;
  speedFactor: number;
}

export const CONDITIONS: ConditionConfig[] = [
  { id: "normal", label: "Normal", speedFactor: 0.6 },
  { id: "peak", label: "Peak Hour", speedFactor: 0.42 },
  { id: "rain", label: "Rain", speedFactor: 0.35 },
];

// Slowed-down simulation clock so riders and officials can track buses cleanly
export const TIME_SCALE = 8;

export interface BusRuntime {
  id: number;
  routeId: string;
  color: string;
  direction: 0 | 1;
  coordIndex: number;
  progress: number;
  baseSpeedKph: number;
  boostMultiplier: number;
  isHolding: boolean;
  holdRemainingSec: number;
}

export interface BusSnapshot {
  id: number;
  routeId: string;
  color: string;
  direction: 0 | 1;
  lat: number;
  lng: number;
  headingDeg: number;
  speedKph: number;
  isHolding: boolean;
  holdRemainingSec: number;
  nearestStop: {
    id: string;
    name: string;
    distanceMeters: number;
  };
}

function computeBearingDeg(from: LatLngTuple, to: LatLngTuple): number {
  const lat1 = (from[0] * Math.PI) / 180;
  const lat2 = (to[0] * Math.PI) / 180;
  const dLng = ((to[1] - from[1]) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function getCondition(id: ConditionId): ConditionConfig {
  return CONDITIONS.find((c) => c.id === id) ?? CONDITIONS[0];
}

export function createBuses(): BusRuntime[] {
  const seedConfigs: Array<{
    id: number;
    routeId: string;
    direction: 0 | 1;
    coordIndex: number;
    baseSpeedKph: number;
  }> = [
    { id: 1, routeId: NETWORK_ROUTES[0]?.id ?? "RJ1", direction: 1, coordIndex: 0, baseSpeedKph: 15 },
    { id: 2, routeId: NETWORK_ROUTES[0]?.id ?? "RJ1", direction: 1, coordIndex: 3, baseSpeedKph: 16 },
    { id: 3, routeId: NETWORK_ROUTES[0]?.id ?? "RJ1", direction: 0, coordIndex: 6, baseSpeedKph: 14 },
    { id: 4, routeId: NETWORK_ROUTES[1]?.id ?? "RK2", direction: 1, coordIndex: 1, baseSpeedKph: 15 },
    { id: 5, routeId: NETWORK_ROUTES[1]?.id ?? "RK2", direction: 0, coordIndex: 4, baseSpeedKph: 14 },
    { id: 6, routeId: NETWORK_ROUTES[2]?.id ?? "ML3", direction: 1, coordIndex: 2, baseSpeedKph: 15 },
  ];

  return seedConfigs.map((cfg) => {
    const route =
      NETWORK_ROUTES.find((r) => r.id === cfg.routeId) ?? NETWORK_ROUTES[0];
    return {
      id: cfg.id,
      routeId: route?.id ?? cfg.routeId,
      color: route?.color ?? "#0f172a",
      direction: cfg.direction,
      coordIndex: cfg.coordIndex,
      progress: 0,
      baseSpeedKph: cfg.baseSpeedKph,
      boostMultiplier: 1,
      isHolding: false,
      holdRemainingSec: 0,
    };
  });
}

export function setDemoBoost(buses: BusRuntime[], active: boolean): BusRuntime[] {
  return buses.map((bus, idx) => ({
    ...bus,
    boostMultiplier: active ? (idx % 2 === 0 ? 1.85 : 1.15) : 1,
  }));
}

export function applyHold(
  buses: BusRuntime[],
  busId: number,
  holdSec = 60,
): BusRuntime[] {
  return buses.map((bus) =>
    bus.id === busId
      ? {
          ...bus,
          isHolding: true,
          holdRemainingSec: Math.max(bus.holdRemainingSec, holdSec),
        }
      : bus,
  );
}

export function stepBuses(
  buses: BusRuntime[],
  dtSimSeconds: number,
  speedFactor: number,
): void {
  if (dtSimSeconds <= 0) return;

  for (const bus of buses) {
    if (bus.isHolding) {
      bus.holdRemainingSec -= dtSimSeconds;
      if (bus.holdRemainingSec <= 0) {
        bus.holdRemainingSec = 0;
        bus.isHolding = false;
      }
      continue;
    }

    const route =
      NETWORK_ROUTES.find((r) => r.id === bus.routeId) ?? NETWORK_ROUTES[0];
    if (!route || route.polyline.length < 2) continue;

    const line =
      bus.direction === 1 ? route.polyline : [...route.polyline].reverse();
    const speedMps =
      ((bus.baseSpeedKph * bus.boostMultiplier * speedFactor) / 3.6);

    let remainingMeters = speedMps * dtSimSeconds;
    let idx = bus.coordIndex % (line.length - 1);
    let prog = bus.progress;

    while (remainingMeters > 0 && line.length >= 2) {
      const a = line[idx] as LatLngTuple;
      const b = line[(idx + 1) % line.length] as LatLngTuple;
      const segLen = Math.max(1, haversineMeters(a, b));
      const distLeft = segLen * (1 - prog);

      if (remainingMeters < distLeft) {
        prog += remainingMeters / segLen;
        remainingMeters = 0;
      } else {
        remainingMeters -= distLeft;
        prog = 0;
        idx += 1;
        if (idx >= line.length - 1) {
          idx = 0;
          bus.direction = bus.direction === 1 ? 0 : 1;
          break;
        }
      }
    }

    bus.coordIndex = idx;
    bus.progress = prog;
  }
}

export function snapshotAll(
  buses: BusRuntime[],
  speedFactor: number,
): BusSnapshot[] {
  return buses.map((bus) => {
    const route =
      NETWORK_ROUTES.find((r) => r.id === bus.routeId) ?? NETWORK_ROUTES[0];
    const line =
      route && route.polyline.length >= 2
        ? bus.direction === 1
          ? route.polyline
          : [...route.polyline].reverse()
        : ([[27.6939, 85.2816], [27.705, 85.314]] as LatLngTuple[]);

    const idx = Math.min(bus.coordIndex, line.length - 2);
    const a = line[idx] ?? ALL_STOPS[0]!;
    const b = line[idx + 1] ?? line[idx]!;
    const aTuple: LatLngTuple = Array.isArray(a) ? a : [a.lat, a.lng];
    const bTuple: LatLngTuple = Array.isArray(b) ? b : [b.lat, b.lng];

    const lat = aTuple[0] + (bTuple[0] - aTuple[0]) * bus.progress;
    const lng = aTuple[1] + (bTuple[1] - aTuple[1]) * bus.progress;
    const headingDeg = computeBearingDeg(aTuple, bTuple);
    const nearest = findNearestStop([lat, lng]);
    const effectiveSpeedKph = bus.isHolding
      ? 0
      : Math.round(bus.baseSpeedKph * bus.boostMultiplier * speedFactor);

    return {
      id: bus.id,
      routeId: bus.routeId,
      color: bus.color,
      direction: bus.direction,
      lat,
      lng,
      headingDeg,
      speedKph: effectiveSpeedKph,
      isHolding: bus.isHolding,
      holdRemainingSec: Math.ceil(bus.holdRemainingSec),
      nearestStop: {
        id: nearest.stop.id,
        name: nearest.stop.name,
        distanceMeters: Math.round(nearest.distanceMeters),
      },
    };
  });
}