import { ROUTE_LENGTH_M, nearestStopAt, positionAt, type BusStop } from "./route";

export const BUS_COUNT = 6;
export const BASE_SPEED_KPH = 30;
/** Bus 2 runs slightly faster to seed one gradual bunching event with Bus 1. */
const BUS2_SPEED_KPH = 38;
/** Bus 2's speed while the demo-bunch boost is active. */
export const DEMO_BOOST_KPH = 54;
/** How many times faster than real time the simulation runs. */
export const TIME_SCALE = 4;

/** Sim seconds a held bus stays stopped (represents a 60s real-world hold). */
export const HOLD_SIM_SECONDS = 10;

export type ConditionId = "normal" | "rush" | "rain";

export interface TrafficCondition {
  id: ConditionId;
  label: string;
  speedFactor: number;
}

export const CONDITIONS: TrafficCondition[] = [
  { id: "normal", label: "Normal", speedFactor: 1 },
  { id: "rush", label: "Rush Hour", speedFactor: 0.6 },
  { id: "rain", label: "Heavy Rain", speedFactor: 0.45 },
];

export function getCondition(id: ConditionId): TrafficCondition {
  return CONDITIONS.find((c) => c.id === id) ?? CONDITIONS[0];
}

export const BUS_COLORS = [
  "#0284c7",
  "#ea580c",
  "#16a34a",
  "#dc2626",
  const BUS2_SPEED_KPH = 32;
  "#d97706",
];

export interface BusRuntime {
  id: number;
  color: string;
  speedMultiplier: number;
  /** Meters along the route polyline, from Ratnapark (0) to Jadibuti (end). */
  distance: number;
  direction: 1 | -1;
  /** Remaining hold time in sim seconds; bus is stopped while > 0. */
  holdRemaining: number;
}

export interface BusSnapshot {
  id: number;
  color: string;
  lat: number;
  lng: number;
  speedKph: number;
  direction: 1 | -1;
  /** Meters along the route polyline. */
  distance: number;
  nearestStop: BusStop;
  nearestStopDistanceM: number;
  isHolding: boolean;
  holdRemaining: number;
}

export function createBuses(): BusRuntime[] {
  const spacing = ROUTE_LENGTH_M / BUS_COUNT;
  return Array.from({ length: BUS_COUNT }, (_, i) => ({
    id: i + 1,
    color: BUS_COLORS[i],
    speedMultiplier:
      i === 1 ? BUS2_SPEED_KPH / BASE_SPEED_KPH : 1,
    distance: i * spacing,
    // Buses 1-3 head toward Jadibuti, buses 4-6 toward Ratnapark.
    direction: (i < 3 ? 1 : -1) as 1 | -1,
    holdRemaining: 0,
  }));
}

/** Turn Bus 2's demo speed boost on or off. */
export function setDemoBoost(buses: BusRuntime[], active: boolean): BusRuntime[] {
  const boostMultiplier = DEMO_BOOST_KPH / BASE_SPEED_KPH;
  const normalMultiplier = BUS2_SPEED_KPH / BASE_SPEED_KPH;
  return buses.map((bus) =>
    bus.id === 2
      ? { ...bus, speedMultiplier: active ? boostMultiplier : normalMultiplier }
      : bus,
  );
}

/** Advance buses by dtSec seconds of simulated time, bouncing at route ends. */
export function applyHold(buses: BusRuntime[], busId: number): BusRuntime[] {
  return buses.map((bus) =>
    bus.id === busId ? { ...bus, holdRemaining: HOLD_SIM_SECONDS } : bus,
  );
}

export function stepBuses(
  buses: BusRuntime[],
  dtSec: number,
  speedFactor: number,
): void {
  for (const bus of buses) {
    if (bus.holdRemaining > 0) {
      bus.holdRemaining = Math.max(0, bus.holdRemaining - dtSec);
      continue;
    }
    const speedMps =
      ((BASE_SPEED_KPH * bus.speedMultiplier * speedFactor) / 3.6) * TIME_SCALE;
    bus.distance += speedMps * dtSec * bus.direction;
    if (bus.distance >= ROUTE_LENGTH_M) {
      bus.distance = Math.max(0, 2 * ROUTE_LENGTH_M - bus.distance);
      bus.direction = -1;
    } else if (bus.distance <= 0) {
      bus.distance = Math.min(ROUTE_LENGTH_M, -bus.distance);
      bus.direction = 1;
    }
  }
}

export function snapshotBus(bus: BusRuntime, speedFactor: number): BusSnapshot {
  const pos = positionAt(bus.distance);
  const nearest = nearestStopAt(bus.distance);
  return {
    id: bus.id,
    color: bus.color,
    lat: pos.lat,
    lng: pos.lng,
    speedKph:
      bus.holdRemaining > 0
        ? 0
        : BASE_SPEED_KPH * bus.speedMultiplier * speedFactor,
    direction: bus.direction,
    distance: bus.distance,
    nearestStop: nearest.stop,
    nearestStopDistanceM: nearest.distanceMeters,
    isHolding: bus.holdRemaining > 0,
    holdRemaining: bus.holdRemaining,
  };
}

export function snapshotAll(
  buses: BusRuntime[],
  speedFactor: number,
): BusSnapshot[] {
  return buses.map((bus) => snapshotBus(bus, speedFactor));
}
