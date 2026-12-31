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

export const TIME_SCALE = 8;

export interface BusRuntime {
  id: number;
  routeId: string;
  corridorLabel: string;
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
  corridorLabel: string;
  color: string;
  direction: 0 | 1;
  lat: number;
  lng: number;
  headingDeg: number;
  speedKph: number;
  isHolding: boolean;
  holdRemainingSec: number;
  source: "SIMULATED";
  nearestStop: {
    id: string;
    name: string;
    distanceMeters: number;
  };
}

export interface StopArrivalEstimate {
  busId: number;
  routeId: string;
  corridorLabel: string;
  color: string;
  direction: 0 | 1;
  terminalName: string;
  etaMinutes: number;
  distanceMeters: number;
  isHolding: boolean;
  holdRemainingSec: number;
  source: "SIMULATED";
}

function getOrderedStopIds(routeId: string, direction: 0 | 1): string[] {
  const route =
    NETWORK_ROUTES.find((r) => r.id === routeId) ?? NETWORK_ROUTES[0];
  if (!route) return [];
  return direction === 1 ? [...route.stopIds] : [...route.stopIds].reverse();
}

function getDirectionalPolyline(
  routeId: string,
  direction: 0 | 1,
  roadLines?: Record<string, LatLngTuple[]>,
): LatLngTuple[] {
  const snapped = roadLines?.[routeId];
  const route =
    NETWORK_ROUTES.find((r) => r.id === routeId) ?? NETWORK_ROUTES[0];
  const base =
    snapped && snapped.length >= 2 ? snapped : (route?.polyline ?? []);
  if (base.length < 2) {
    return [
      [27.705, 85.3142],
      [27.6939, 85.3198],
    ];
  }
  return direction === 1 ? base : [...base].reverse();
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
  return CONDITIONS.find((c) => c.id === id) ?? CONDITIONS[0]!;
}

export function createBuses(): BusRuntime[] {
  const seeds: Array<{
    id: number;
    routeId: string;
    corridorLabel: string;
    direction: 0 | 1;
    coordIndex: number;
    baseSpeedKph: number;
  }> = [
    {
      id: 1,
      routeId: "RJ1",
      corridorLabel: "Jadibuti ↔ Ratnapark",
      direction: 0,
      coordIndex: 0,
      baseSpeedKph: 15,
    },
    {
      id: 2,
      routeId: "RJ1",
      corridorLabel: "Ratnapark ↔ Jadibuti",
      direction: 1,
      coordIndex: 1,
      baseSpeedKph: 18,
    },
    {
      id: 3,
      routeId: "RJ1",
      corridorLabel: "Jadibuti ↔ Ratnapark",
      direction: 0,
      coordIndex: 2,
      baseSpeedKph: 14,
    },
    {
      id: 4,
      routeId: "RK2",
      corridorLabel: "Kalanki ↔ NAC / New Road",
      direction: 0,
      coordIndex: 0,
      baseSpeedKph: 16,
    },
    {
      id: 5,
      routeId: "RK2",
      corridorLabel: "NAC / New Road ↔ Kalanki",
      direction: 1,
      coordIndex: 1,
      baseSpeedKph: 15,
    },
    {
      id: 6,
      routeId: "ML3",
      corridorLabel: "Lagankhel ↔ Ratnapark",
      direction: 0,
      coordIndex: 1,
      baseSpeedKph: 15,
    },
  ];

  return seeds.map((cfg) => {
    const route =
      NETWORK_ROUTES.find((r) => r.id === cfg.routeId) ?? NETWORK_ROUTES[0]!;
    const maxSeg = Math.max(0, route.polyline.length - 2);
    return {
      id: cfg.id,
      routeId: route.id,
      corridorLabel: cfg.corridorLabel,
      color: route.color,
      direction: cfg.direction,
      coordIndex: Math.min(cfg.coordIndex, maxSeg),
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
    boostMultiplier: active ? (idx % 2 === 0 ? 1.9 : 1.1) : 1,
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
  roadLines?: Record<string, LatLngTuple[]>,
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

    const line = getDirectionalPolyline(bus.routeId, bus.direction, roadLines);
    const segCount = line.length - 1;
    if (segCount < 1) continue;

    const speedMps =
      (bus.baseSpeedKph * bus.boostMultiplier * Math.max(0.2, speedFactor)) /
      3.6;

    let remainingMeters = speedMps * dtSimSeconds;
    let idx = Math.min(Math.max(0, bus.coordIndex), segCount - 1);
    let prog = Math.min(Math.max(0, bus.progress), 0.9999);

    let guard = 0;
    while (remainingMeters > 0 && guard < 128) {
      guard += 1;
      const a = line[idx]!;
      const b = line[idx + 1]!;
      const segLen = Math.max(1, haversineMeters(a, b));
      const distLeft = segLen * (1 - prog);

      if (remainingMeters < distLeft) {
        prog += remainingMeters / segLen;
        remainingMeters = 0;
      } else {
        remainingMeters -= distLeft;
        prog = 0;
        idx += 1;
        if (idx >= segCount) {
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
  roadLines?: Record<string, LatLngTuple[]>,
): BusSnapshot[] {
  const safeFactor = Math.max(0.2, speedFactor);

  return buses.map((bus) => {
    const line = getDirectionalPolyline(bus.routeId, bus.direction, roadLines);
    const maxIdx = Math.max(0, line.length - 2);
    const idx = Math.min(Math.max(0, bus.coordIndex), maxIdx);
    const a = line[idx] ?? [ALL_STOPS[0]!.lat, ALL_STOPS[0]!.lng];
    const b = line[Math.min(idx + 1, line.length - 1)] ?? a;

    const prog = Math.min(Math.max(0, bus.progress), 1);
    const lat = a[0] + (b[0] - a[0]) * prog;
    const lng = a[1] + (b[1] - a[1]) * prog;
    const headingDeg = computeBearingDeg(a, b);
    const nearest = findNearestStop([lat, lng]);
    const effectiveSpeedKph = bus.isHolding
      ? 0
      : Math.round(bus.baseSpeedKph * bus.boostMultiplier * safeFactor);

    return {
      id: bus.id,
      routeId: bus.routeId,
      corridorLabel: bus.corridorLabel,
      color: bus.color,
      direction: bus.direction,
      lat,
      lng,
      headingDeg,
      speedKph: effectiveSpeedKph,
      isHolding: bus.isHolding,
      holdRemainingSec: Math.ceil(bus.holdRemainingSec),
      source: "SIMULATED" as const,
      nearestStop: {
        id: nearest.stop.id,
        name: nearest.stop.name,
        distanceMeters: Math.round(nearest.distanceMeters),
      },
    };
  });
}

export function computeStopArrivals(
  stopId: string | null,
  destinationStopId: string | null,
  buses: BusRuntime[],
  speedFactor: number,
  roadLines?: Record<string, LatLngTuple[]>,
): StopArrivalEstimate[] {
  const safeFactor = Math.max(0.2, speedFactor);

  if (!stopId) {
    return buses.map((bus) => {
      const ordered = getOrderedStopIds(bus.routeId, bus.direction);
      const terminalId = ordered[ordered.length - 1] ?? "";
      const terminalName =
        ALL_STOPS.find((s) => s.id === terminalId)?.name ?? bus.corridorLabel;
      const line = getDirectionalPolyline(bus.routeId, bus.direction, roadLines);
      const idx = Math.min(Math.max(0, bus.coordIndex), line.length - 1);
      const currentPos = line[idx] ?? [ALL_STOPS[0]!.lat, ALL_STOPS[0]!.lng];
      const nearest = findNearestStop(currentPos);

      return {
        busId: bus.id,
        routeId: bus.routeId,
        corridorLabel: bus.corridorLabel,
        color: bus.color,
        direction: bus.direction,
        terminalName,
        etaMinutes: bus.isHolding ? 0 : 2,
        distanceMeters: Math.round(nearest.distanceMeters),
        isHolding: bus.isHolding,
        holdRemainingSec: Math.ceil(bus.holdRemainingSec),
        source: "SIMULATED" as const,
      };
    });
  }

  const stop = ALL_STOPS.find((s) => s.id === stopId);
  if (!stop) return [];
  const target: LatLngTuple = [stop.lat, stop.lng];

  return buses
    .filter((bus) => {
      const ordered = getOrderedStopIds(bus.routeId, bus.direction);
      const stopPos = ordered.indexOf(stopId);
      if (stopPos === -1) return false;

      const line = getDirectionalPolyline(bus.routeId, bus.direction, roadLines);
      const ratio = line.length > 1 ? bus.coordIndex / (line.length - 1) : 0;
      const approxStopIdx = ratio * Math.max(1, ordered.length - 1);
      if (approxStopIdx > stopPos + 0.5) return false;

      if (destinationStopId && destinationStopId !== stopId) {
        const destPos = ordered.indexOf(destinationStopId);
        if (destPos === -1 || destPos <= stopPos) return false;
      }

      return true;
    })
    .map((bus) => {
      const ordered = getOrderedStopIds(bus.routeId, bus.direction);
      const terminalId = ordered[ordered.length - 1] ?? "";
      const terminalName =
        ALL_STOPS.find((s) => s.id === terminalId)?.name ?? bus.corridorLabel;

      const line = getDirectionalPolyline(bus.routeId, bus.direction, roadLines);
      const maxIdx = Math.max(0, line.length - 2);
      const idx = Math.min(Math.max(0, bus.coordIndex), maxIdx);
      const a = line[idx] ?? target;
      const b = line[Math.min(idx + 1, line.length - 1)] ?? a;
      const prog = Math.min(Math.max(0, bus.progress), 1);
      const currentPos: LatLngTuple = [
        a[0] + (b[0] - a[0]) * prog,
        a[1] + (b[1] - a[1]) * prog,
      ];

      const distanceMeters = Math.round(haversineMeters(currentPos, target));
      const effectiveKph = bus.isHolding
        ? 0
        : Math.max(6, bus.baseSpeedKph * bus.boostMultiplier * safeFactor);
      const travelSec =
        effectiveKph > 0 ? distanceMeters / (effectiveKph / 3.6) : 0;
      const holdSec = bus.isHolding ? bus.holdRemainingSec : 0;
      const etaMinutes = Math.max(1, Math.round((travelSec + holdSec) / 60));

      return {
        busId: bus.id,
        routeId: bus.routeId,
        corridorLabel: bus.corridorLabel,
        color: bus.color,
        direction: bus.direction,
        terminalName,
        etaMinutes,
        distanceMeters,
        isHolding: bus.isHolding,
        holdRemainingSec: Math.ceil(holdSec),
        source: "SIMULATED" as const,
      };
    })
    .sort((a, b) => a.etaMinutes - b.etaMinutes);
}