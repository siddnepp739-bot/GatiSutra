import { ALL_STOPS, NETWORK_ROUTES, haversineMeters, type LatLngTuple } from "@/lib/network";
import type { BusRuntime, ConditionId } from "@/lib/simulation"; // keep your existing types

export interface StopArrivalEstimate {
  busId: number;
  routeId: string;
  color: string;
  direction: 0 | 1;
  etaMinutes: number;
  distanceMeters: number;
  isHolding: boolean;
  holdRemainingSec: number;
  source: "SIMULATED";
}

export function computeStopArrivals(
  stopId: string,
  buses: BusRuntime[],
  speedFactor: number,
): StopArrivalEstimate[] {
  const stop = ALL_STOPS.find((s) => s.id === stopId);
  if (!stop) return [];

  const target: LatLngTuple = [stop.lat, stop.lng];
  const safeFactor = Math.max(0.2, speedFactor);

  return buses
    .filter((bus) => {
      const route = NETWORK_ROUTES.find((r) => r.id === bus.routeId);
      return route ? route.stopIds.includes(stopId) : false;
    })
    .map((bus) => {
      const route = NETWORK_ROUTES.find((r) => r.id === bus.routeId) ?? NETWORK_ROUTES[0]!;
      const line = bus.direction === 1 ? route.polyline : [...route.polyline].reverse();
      const idx = Math.min(Math.max(0, bus.coordIndex), Math.max(0, line.length - 1));
      const currentPos: LatLngTuple = line[idx] ?? target;

      const distanceMeters = Math.round(haversineMeters(currentPos, target));
      const effectiveKph = bus.isHolding
        ? 0
        : Math.max(6, bus.baseSpeedKph * bus.boostMultiplier * safeFactor);
      const travelSec = effectiveKph > 0 ? distanceMeters / (effectiveKph / 3.6) : 0;
      const holdSec = bus.isHolding ? bus.holdRemainingSec : 0;
      const etaMinutes = Math.max(1, Math.round((travelSec + holdSec) / 60));

      return {
        busId: bus.id,
        routeId: bus.routeId,
        color: bus.color,
        direction: bus.direction,
        etaMinutes,
        distanceMeters,
        isHolding: bus.isHolding,
        holdRemainingSec: Math.ceil(holdSec),
        source: "SIMULATED" as const,
      };
    })
    .sort((a, b) => a.etaMinutes - b.etaMinutes);
}