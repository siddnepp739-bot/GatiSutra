import {
  ALL_STOPS,
  NETWORK_ROUTES,
  findNearestStop,
  haversineMeters,
  type LatLngTuple,
  type NetworkRoute,
  type Stop,
} from "@/lib/network";

export type TripStep =
  | {
      type: "walk";
      fromLabel: string;
      toStop: Stop;
      distanceMeters: number;
      minutes: number;
      path: LatLngTuple[];
    }
  | {
      type: "bus";
      route: NetworkRoute;
      fromStop: Stop;
      toStop: Stop;
      stopsCount: number;
      minutes: number;
    };

export interface TripPlan {
  originLabel: string;
  destinationStop: Stop;
  totalMinutes: number;
  steps: TripStep[];
}

function estimateWalkMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / 75));
}

function findDirectRoute(
  fromId: string,
  toId: string,
): { route: NetworkRoute; stopsCount: number } | null {
  for (const route of NETWORK_ROUTES) {
    const i = route.stopIds.indexOf(fromId);
    const j = route.stopIds.indexOf(toId);
    if (i !== -1 && j !== -1 && i !== j) {
      return { route, stopsCount: Math.abs(j - i) };
    }
  }
  return null;
}

export function planTrip(
  originCoords: LatLngTuple,
  originLabel: string,
  destinationStopId: string,
  speedFactor = 0.6,
): TripPlan | null {
  const destStop = ALL_STOPS.find((s) => s.id === destinationStopId);
  if (!destStop) return null;

  const startNearest = findNearestStop(originCoords);
  const steps: TripStep[] = [];
  let totalMinutes = 0;

  if (startNearest.distanceMeters >= 40) {
    const walkMin = estimateWalkMinutes(startNearest.distanceMeters);
    steps.push({
      type: "walk",
      fromLabel: originLabel,
      toStop: startNearest.stop,
      distanceMeters: Math.round(startNearest.distanceMeters),
      minutes: walkMin,
      path: [originCoords, [startNearest.stop.lat, startNearest.stop.lng]],
    });
    totalMinutes += walkMin;
  }

  const boardStop = startNearest.stop;
  if (boardStop.id === destStop.id) {
    return {
      originLabel,
      destinationStop: destStop,
      totalMinutes: Math.max(1, totalMinutes),
      steps,
    };
  }

  const direct = findDirectRoute(boardStop.id, destStop.id);
  const busSpeedFactor = Math.max(0.25, speedFactor);

  if (direct) {
    const busMin = Math.max(2, Math.round((direct.stopsCount * 3.5) / busSpeedFactor));
    steps.push({
      type: "bus",
      route: direct.route,
      fromStop: boardStop,
      toStop: destStop,
      stopsCount: direct.stopsCount,
      minutes: busMin,
    });
    totalMinutes += busMin;
  } else {
    // Single-transfer fallback via shared interchange stop (e.g., Ratnapark S01)
    let bestTransfer: {
      transferStop: Stop;
      first: { route: NetworkRoute; stopsCount: number };
      second: { route: NetworkRoute; stopsCount: number };
    } | null = null;

    for (const candidate of ALL_STOPS) {
      if (candidate.id === boardStop.id || candidate.id === destStop.id) continue;
      const first = findDirectRoute(boardStop.id, candidate.id);
      const second = findDirectRoute(candidate.id, destStop.id);
      if (first && second) {
        const score = first.stopsCount + second.stopsCount;
        if (!bestTransfer || score < bestTransfer.first.stopsCount + bestTransfer.second.stopsCount) {
          bestTransfer = { transferStop: candidate, first, second };
        }
      }
    }

    if (bestTransfer) {
      const leg1Min = Math.max(
        2,
        Math.round((bestTransfer.first.stopsCount * 3.5) / busSpeedFactor),
      );
      const transferMin = 3;
      const leg2Min = Math.max(
        2,
        Math.round((bestTransfer.second.stopsCount * 3.5) / busSpeedFactor),
      );

      steps.push({
        type: "bus",
        route: bestTransfer.first.route,
        fromStop: boardStop,
        toStop: bestTransfer.transferStop,
        stopsCount: bestTransfer.first.stopsCount,
        minutes: leg1Min,
      });
      steps.push({
        type: "walk",
        fromLabel: `${bestTransfer.transferStop.name} transfer`,
        toStop: bestTransfer.transferStop,
        distanceMeters: 30,
        minutes: transferMin,
        path: [
          [bestTransfer.transferStop.lat, bestTransfer.transferStop.lng],
          [bestTransfer.transferStop.lat + 0.0002, bestTransfer.transferStop.lng + 0.0002],
        ],
      });
      steps.push({
        type: "bus",
        route: bestTransfer.second.route,
        fromStop: bestTransfer.transferStop,
        toStop: destStop,
        stopsCount: bestTransfer.second.stopsCount,
        minutes: leg2Min,
      });
      totalMinutes += leg1Min + transferMin + leg2Min;
    } else {
      const fallbackMeters = Math.round(
        haversineMeters([boardStop.lat, boardStop.lng], [destStop.lat, destStop.lng]),
      );
      const walkMin = estimateWalkMinutes(fallbackMeters);
      steps.push({
        type: "walk",
        fromLabel: boardStop.name,
        toStop: destStop,
        distanceMeters: fallbackMeters,
        minutes: walkMin,
        path: [
          [boardStop.lat, boardStop.lng],
          [destStop.lat, destStop.lng],
        ],
      });
      totalMinutes += walkMin;
    }
  }

  return {
    originLabel,
    destinationStop: destStop,
    totalMinutes: Math.max(1, totalMinutes),
    steps,
  };
}