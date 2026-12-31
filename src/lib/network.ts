export type LatLngTuple = [number, number];

export interface Stop {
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
  polyline: LatLngTuple[];
}

export const ALL_STOPS: Stop[] = [
  { id: "S01", name: "Ratnapark", lat: 27.705, lng: 85.3142 },
  { id: "S02", name: "Sahid Gate", lat: 27.6987, lng: 85.3133 },
  { id: "S03", name: "Tripureshwor", lat: 27.6941, lng: 85.3125 },
  { id: "S04", name: "Kupondole", lat: 27.6889, lng: 85.3168 },
  { id: "S05", name: "Pulchowk", lat: 27.6786, lng: 85.3179 },
  { id: "S06", name: "Jawalakhel", lat: 27.6736, lng: 85.3135 },
  { id: "S07", name: "Lagankhel", lat: 27.6673, lng: 85.3231 },
  { id: "S08", name: "Maitighar", lat: 27.6939, lng: 85.3198 },
  { id: "S09", name: "New Baneshwor", lat: 27.6915, lng: 85.3422 },
  { id: "S10", name: "Kalanki", lat: 27.6939, lng: 85.2816 },
  { id: "S11", name: "Soalteemode", lat: 27.6968, lng: 85.2974 },
  { id: "S12", name: "NAC / New Road", lat: 27.7042, lng: 85.3106 },
  { id: "S13", name: "Koteshwor", lat: 27.6781, lng: 85.3496 },
  { id: "S14", name: "Jadibuti", lat: 27.6744, lng: 85.3556 },
];

// Fallback road/bridge-aligned polylines so buses never cut across rivers offline
export const NETWORK_ROUTES: NetworkRoute[] = [
  {
    id: "RJ1",
    shortName: "RJ1",
    longName: "Ratnapark - Jadibuti",
    color: "#10B981",
    stopIds: ["S01", "S08", "S09", "S13", "S14"],
    polyline: [
      [27.705, 85.3142], // Ratnapark
      [27.7016, 85.3156], // Bhadrakali / Singha Durbar West
      [27.6979, 85.3176], // Singha Durbar
      [27.6939, 85.3198], // Maitighar
      [27.6929, 85.3274], // Bijuli Bazar
      [27.6918, 85.3318], // Dhobikhola Bridge (Bijuli Bazar)
      [27.6915, 85.3422], // New Baneshwor
      [27.6869, 85.3469], // Tinkune
      [27.6781, 85.3496], // Koteshwor
      [27.6744, 85.3556], // Jadibuti
    ],
  },
  {
    id: "RK2",
    shortName: "RK2",
    longName: "Ratnapark - Kalanki",
    color: "#0EA5E9",
    stopIds: ["S12", "S01", "S11", "S10"],
    polyline: [
      [27.7042, 85.3106], // NAC / New Road
      [27.705, 85.3142], // Ratnapark
      [27.6987, 85.3133], // Sahid Gate
      [27.6941, 85.3125], // Tripureshwor
      [27.6946, 85.3055], // Teku / Bishnumati Bridge
      [27.6968, 85.2974], // Soalteemode / Kalimati
      [27.6949, 85.2896], // Ravi Bhawan / Bafal approach
      [27.6939, 85.2816], // Kalanki
    ],
  },
  {
    id: "ML3",
    shortName: "ML3",
    longName: "Ratnapark - Lagankhel",
    color: "#D97706",
    stopIds: ["S01", "S02", "S03", "S04", "S05", "S06", "S07"],
    polyline: [
      [27.705, 85.3142], // Ratnapark
      [27.6987, 85.3133], // Sahid Gate
      [27.6941, 85.3125], // Tripureshwor
      [27.6921, 85.3149], // Thapathali north
      [27.6897, 85.3164], // Bagmati Bridge (Thapathali)
      [27.6889, 85.3168], // Kupondole
      [27.6836, 85.3176], // Kandevtasthan / Pulchowk road
      [27.6786, 85.3179], // Pulchowk
      [27.6736, 85.3135], // Jawalakhel
      [27.6699, 85.3182], // Kumaripati approach
      [27.6673, 85.3231], // Lagankhel
    ],
  },
];

export function haversineMeters(a: LatLngTuple, b: LatLngTuple): number {
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function findNearestStop(coords: LatLngTuple): {
  stop: Stop;
  distanceMeters: number;
} {
  let bestStop = ALL_STOPS[0]!;
  let bestDist = Infinity;

  for (const stop of ALL_STOPS) {
    const d = haversineMeters(coords, [stop.lat, stop.lng]);
    if (d < bestDist) {
      bestDist = d;
      bestStop = stop;
    }
  }

  return { stop: bestStop, distanceMeters: bestDist };
}

/**
 * Fetches exact road-following geometry from the public OSRM demo server
 * and updates NETWORK_ROUTES polylines in place so both MapView and simulation
 * follow actual streets and bridges. Falls back silently if offline.
 */
export async function hydrateRoadPolylines(): Promise<boolean> {
  let updated = false;

  await Promise.all(
    NETWORK_ROUTES.map(async (route) => {
      if (route.polyline.length < 2) return;
      const coordsParam = route.polyline
        .map(([lat, lng]) => `${lng},${lat}`)
        .join(";");
      const url = `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`;

      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as {
          routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
        };
        const rawCoords = data.routes?.[0]?.geometry?.coordinates;
        if (!rawCoords || rawCoords.length < 2) return;

        // OSRM returns [lng, lat]; Leaflet expects [lat, lng]
        route.polyline = rawCoords.map(([lng, lat]) => [lat, lng]);
        updated = true;
      } catch {
        // Keep bridge-aligned fallback polyline if offline or rate-limited
      }
    }),
  );

  return updated;
}