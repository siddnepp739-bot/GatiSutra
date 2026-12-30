export type LatLngTuple = [number, number];

export interface NetworkStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface NetworkRoute {
  id: string;
  shortName: string;
  longName: string;
  color: string;
  stopIds: string[];
  /** Road-following polyline coordinates in order from start -> end. */
  polyline: LatLngTuple[];
}

export const STOPS_BY_ID: Record<string, NetworkStop> = {
  // Corridor 1: Ratnapark - Jadibuti (RJ1)
  S01: { id: "S01", name: "Ratnapark", lat: 27.7056, lng: 85.3142 },
  S02: { id: "S02", name: "Maitighar", lat: 27.6939, lng: 85.3218 },
  S03: { id: "S03", name: "New Baneshwor", lat: 27.6889, lng: 85.3356 },
  S04: { id: "S04", name: "Tinkune", lat: 27.6844, lng: 85.3489 },
  S05: { id: "S05", name: "Koteshwor", lat: 27.6781, lng: 85.3496 },
  S06: { id: "S06", name: "Jadibuti", lat: 27.6752, lng: 85.3585 },

  // Corridor 2: Ratnapark - Kalanki (RK2)
  S07: { id: "S07", name: "Tripureshwor", lat: 27.6948, lng: 85.3142 },
  S08: { id: "S08", name: "Teku", lat: 27.6952, lng: 85.3055 },
  S09: { id: "S09", name: "Kalimati", lat: 27.6989, lng: 85.2981 },
  S10: { id: "S10", name: "Kalanki", lat: 27.6933, lng: 85.2816 },

  // Corridor 3: Maitighar - Lagankhel (ML3)
  S11: { id: "S11", name: "Thapathali", lat: 27.6897, lng: 85.3186 },
  S12: { id: "S12", name: "Kupondole", lat: 27.6849, lng: 85.3173 },
  S13: { id: "S13", name: "Pulchowk", lat: 27.6784, lng: 85.3168 },
  S14: { id: "S14", name: "Lagankhel", lat: 27.6675, lng: 85.3235 },
};

export const ALL_STOPS: NetworkStop[] = Object.values(STOPS_BY_ID);

export const NETWORK_ROUTES: NetworkRoute[] = [
  {
    id: "RATNAPARK_JADIBUTI",
    shortName: "RJ1",
    longName: "Ratnapark - Jadibuti Corridor",
    color: "#2563eb", // Blue
    stopIds: ["S01", "S02", "S03", "S04", "S05", "S06"],
    polyline: [
      [27.7056, 85.3142], // Ratnapark
      [27.7031, 85.3147],
      [27.7002, 85.3168],
      [27.6982, 85.3195],
      [27.6956, 85.3208],
      [27.6939, 85.3218], // Maitighar
      [27.6932, 85.3248],
      [27.6921, 85.3282],
      [27.6904, 85.3318],
      [27.6889, 85.3356], // New Baneshwor
      [27.6875, 85.3398],
      [27.6859, 85.3444],
      [27.6844, 85.3489], // Tinkune
      [27.6815, 85.3492],
      [27.6781, 85.3496], // Koteshwor
      [27.6768, 85.3536],
      [27.6752, 85.3585], // Jadibuti
    ],
  },
  {
    id: "RATNAPARK_KALANKI",
    shortName: "RK2",
    longName: "Ratnapark - Kalanki",
    color: "#16a34a", // Green
    stopIds: ["S01", "S07", "S08", "S09", "S10"],
    polyline: [
      [27.7056, 85.3142], // Ratnapark
      [27.7018, 85.3144],
      [27.6985, 85.3143],
      [27.6948, 85.3142], // Tripureshwor
      [27.6950, 85.3098],
      [27.6952, 85.3055], // Teku
      [27.6970, 85.3018],
      [27.6989, 85.2981], // Kalimati
      [27.6968, 85.2898],
      [27.6933, 85.2816], // Kalanki
    ],
  },
  {
    id: "MAITIGHAR_LAGANKHEL",
    shortName: "ML3",
    longName: "Maitighar - Lagankhel",
    color: "#9333ea", // Purple
    stopIds: ["S02", "S11", "S12", "S13", "S14"],
    polyline: [
      [27.6939, 85.3218], // Maitighar
      [27.6918, 85.3202],
      [27.6897, 85.3186], // Thapathali
      [27.6873, 85.3179],
      [27.6849, 85.3173], // Kupondole
      [27.6816, 85.3170],
      [27.6784, 85.3168], // Pulchowk
      [27.6730, 85.3201],
      [27.6675, 85.3235], // Lagankhel
    ],
  },
];

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: LatLngTuple, b: LatLngTuple): number {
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

export interface NearestNetworkStop {
  stop: NetworkStop;
  distanceMeters: number;
  walkMinutes: number;
}

/** Find the closest stop to any [lat, lng] point (walking speed ~4.5 km/h = 75 m/min). */
export function findNearestStop(point: LatLngTuple): NearestNetworkStop {
  let bestStop = ALL_STOPS[0];
  let bestDist = Infinity;

  for (const stop of ALL_STOPS) {
    const dist = haversineMeters(point, [stop.lat, stop.lng]);
    if (dist < bestDist) {
      bestDist = dist;
      bestStop = stop;
    }
  }

  return {
    stop: bestStop,
    distanceMeters: Math.round(bestDist),
    walkMinutes: Math.max(1, Math.round(bestDist / 75)),
  };
}