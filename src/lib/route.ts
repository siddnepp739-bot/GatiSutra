export interface BusStop {
  id: number;
  name: string;
  lat: number;
  lng: number;
}

export const STOPS: BusStop[] = [
  { id: 1, name: "Ratnapark", lat: 27.7056, lng: 85.3142 },
  { id: 2, name: "Maitighar", lat: 27.6939, lng: 85.3218 },
  { id: 3, name: "New Baneshwor", lat: 27.6889, lng: 85.3356 },
  { id: 4, name: "Tinkune", lat: 27.6844, lng: 85.3489 },
  { id: 5, name: "Koteshwor", lat: 27.6781, lng: 85.3496 },
  { id: 6, name: "Jadibuti", lat: 27.6752, lng: 85.3585 },
];

export type LatLngTuple = [number, number];

export const ROUTE_POINTS: LatLngTuple[] = STOPS.map((s) => [s.lat, s.lng]);

const EARTH_RADIUS_M = 6371000;

function haversineMeters(a: LatLngTuple, b: LatLngTuple): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

const SEGMENT_LENGTHS: number[] = ROUTE_POINTS.slice(0, -1).map((p, i) =>
  haversineMeters(p, ROUTE_POINTS[i + 1]),
);

/** Distance from the start of the route to each stop, in meters. */
const CUMULATIVE: number[] = STOPS.map((_, i) =>
  SEGMENT_LENGTHS.slice(0, i).reduce((sum, len) => sum + len, 0),
);

export const ROUTE_LENGTH_M: number = CUMULATIVE[CUMULATIVE.length - 1];

export interface RoutePosition {
  lat: number;
  lng: number;
}

/** Interpolate a point on the route polyline at `distance` meters from the start. */
export function positionAt(distance: number): RoutePosition {
  const d = Math.max(0, Math.min(ROUTE_LENGTH_M, distance));
  let i = 0;
  while (i < SEGMENT_LENGTHS.length - 1 && CUMULATIVE[i + 1] < d) i++;
  const segStart = CUMULATIVE[i];
  const segLen = SEGMENT_LENGTHS[i];
  const t = segLen === 0 ? 0 : (d - segStart) / segLen;
  const a = ROUTE_POINTS[i];
  const b = ROUTE_POINTS[i + 1];
  return {
    lat: a[0] + (b[0] - a[0]) * t,
    lng: a[1] + (b[1] - a[1]) * t,
  };
}

export interface NearestStop {
  stop: BusStop;
  distanceMeters: number;
}

/** The stop closest (along the route) to the given distance from the start. */
export function nearestStopAt(distance: number): NearestStop {
  let best = STOPS[0];
  let bestDist = Infinity;
  STOPS.forEach((stop, i) => {
    const gap = Math.abs(CUMULATIVE[i] - distance);
    if (gap < bestDist) {
      bestDist = gap;
      best = stop;
    }
  });
  return { stop: best, distanceMeters: bestDist };
}
