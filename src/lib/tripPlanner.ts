import {
  NETWORK_ROUTES,
  STOPS_BY_ID,
  findNearestStop,
  type LatLngTuple,
  type NetworkRoute,
  type NetworkStop,
} from "@/lib/network";

export type TripStep =
  | {
      type: "walk";
      fromLabel: string;
      toLabel: string;
      distanceMeters: number;
      minutes: number;
      path: LatLngTuple[];
    }
  | {
      type: "bus";
      route: NetworkRoute;
      fromStop: NetworkStop;
      toStop: NetworkStop;
      stopsCount: number;
      minutes: number;
      headsign: string;
    };

export interface TripPlan {
  steps: TripStep[];
  totalMinutes: number;
  transfers: number;
}

const MINUTES_PER_STOP_NORMAL = 5;
const TRANSFER_WAIT_MINUTES = 6;

function estimateBusMinutes(stopsCount: number, speedFactor: number): number {
  const safeFactor = Math.max(0.35, speedFactor || 1);
  return Math.max(2, Math.round((stopsCount * MINUTES_PER_STOP_NORMAL) / safeFactor));
}

function getHeadsign(route: NetworkRoute, fromIdx: number, toIdx: number): string {
  const endStopId =
    toIdx >= fromIdx
      ? route.stopIds[route.stopIds.length - 1]
      : route.stopIds[0];
  return STOPS_BY_ID[endStopId]?.name ?? route.longName;
}

/**
 * Compute a door-to-door trip plan (walk -> direct bus OR 1-transfer -> walk).
 */
export function planTrip(
  origin: LatLngTuple,
  destination: LatLngTuple,
  speedFactor = 1,
): TripPlan | null {
  const startWalk = findNearestStop(origin);
  const endWalk = findNearestStop(destination);

  const originStop = startWalk.stop;
  const destStop = endWalk.stop;

  // Same stop — just walk
  if (originStop.id === destStop.id) {
    return {
      steps: [
        {
          type: "walk",
          fromLabel: "Your location",
          toLabel: "Destination",
          distanceMeters: startWalk.distanceMeters + endWalk.distanceMeters,
          minutes: Math.max(1, startWalk.walkMinutes + endWalk.walkMinutes),
          path: [origin, destination],
        },
      ],
      totalMinutes: Math.max(1, startWalk.walkMinutes + endWalk.walkMinutes),
      transfers: 0,
    };
  }

  // 1) Try Direct Route
  for (const route of NETWORK_ROUTES) {
    const fromIdx = route.stopIds.indexOf(originStop.id);
    const toIdx = route.stopIds.indexOf(destStop.id);
    if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
      const stopsCount = Math.abs(toIdx - fromIdx);
      const busMin = estimateBusMinutes(stopsCount, speedFactor);
      const steps: TripStep[] = [
        {
          type: "walk",
          fromLabel: "Your location",
          toLabel: originStop.name,
          distanceMeters: startWalk.distanceMeters,
          minutes: startWalk.walkMinutes,
          path: [origin, [originStop.lat, originStop.lng]],
        },
        {
          type: "bus",
          route,
          fromStop: originStop,
          toStop: destStop,
          stopsCount,
          minutes: busMin,
          headsign: getHeadsign(route, fromIdx, toIdx),
        },
        {
          type: "walk",
          fromLabel: destStop.name,
          toLabel: "Destination",
          distanceMeters: endWalk.distanceMeters,
          minutes: endWalk.walkMinutes,
          path: [[destStop.lat, destStop.lng], destination],
        },
      ];
      return {
        steps,
        totalMinutes: startWalk.walkMinutes + busMin + endWalk.walkMinutes,
        transfers: 0,
      };
    }
  }

  // 2) Try 1-Transfer Route via a shared hub stop (e.g. Ratnapark, Maitighar)
  const originRoutes = NETWORK_ROUTES.filter((r) =>
    r.stopIds.includes(originStop.id),
  );
  const destRoutes = NETWORK_ROUTES.filter((r) =>
    r.stopIds.includes(destStop.id),
  );

  let bestPlan: TripPlan | null = null;

  for (const r1 of originRoutes) {
    for (const r2 of destRoutes) {
      if (r1.id === r2.id) continue;
      const sharedStopIds = r1.stopIds.filter((id) => r2.stopIds.includes(id));

      for (const hubId of sharedStopIds) {
        const hubStop = STOPS_BY_ID[hubId];
        const r1From = r1.stopIds.indexOf(originStop.id);
        const r1To = r1.stopIds.indexOf(hubId);
        const r2From = r2.stopIds.indexOf(hubId);
        const r2To = r2.stopIds.indexOf(destStop.id);

        if (r1From === r1To || r2From === r2To) continue;

        const leg1Stops = Math.abs(r1To - r1From);
        const leg2Stops = Math.abs(r2To - r2From);
        const leg1Min = estimateBusMinutes(leg1Stops, speedFactor);
        const leg2Min = estimateBusMinutes(leg2Stops, speedFactor);
        const total =
          startWalk.walkMinutes +
          leg1Min +
          TRANSFER_WAIT_MINUTES +
          leg2Min +
          endWalk.walkMinutes;

        if (!bestPlan || total < bestPlan.totalMinutes) {
          bestPlan = {
            transfers: 1,
            totalMinutes: total,
            steps: [
              {
                type: "walk",
                fromLabel: "Your location",
                toLabel: originStop.name,
                distanceMeters: startWalk.distanceMeters,
                minutes: startWalk.walkMinutes,
                path: [origin, [originStop.lat, originStop.lng]],
              },
              {
                type: "bus",
                route: r1,
                fromStop: originStop,
                toStop: hubStop,
                stopsCount: leg1Stops,
                minutes: leg1Min,
                headsign: getHeadsign(r1, r1From, r1To),
              },
              {
                type: "walk",
                fromLabel: `${hubStop.name} (transfer)`,
                toLabel: `${r2.shortName} stop`,
                distanceMeters: 40,
                minutes: TRANSFER_WAIT_MINUTES,
                path: [[hubStop.lat, hubStop.lng]],
              },
              {
                type: "bus",
                route: r2,
                fromStop: hubStop,
                toStop: destStop,
                stopsCount: leg2Stops,
                minutes: leg2Min,
                headsign: getHeadsign(r2, r2From, r2To),
              },
              {
                type: "walk",
                fromLabel: destStop.name,
                toLabel: "Destination",
                distanceMeters: endWalk.distanceMeters,
                minutes: endWalk.walkMinutes,
                path: [[destStop.lat, destStop.lng], destination],
              },
            ],
          };
        }
      }
    }
  }

  return bestPlan;
}