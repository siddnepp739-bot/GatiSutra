import JSZip from "jszip";
import { ALL_STOPS, NETWORK_ROUTES } from "@/lib/network";

export interface GtfsValidationResult {
  valid: boolean;
  errors: string[];
  counts: {
    stops: number;
    routes: number;
    trips: number;
    stopTimes: number;
    shapes: number;
  };
}

function escapeCsv(value: string | number): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const head = headers.join(",");
  const body = rows.map((row) => row.map(escapeCsv).join(",")).join("\n");
  return `${head}\n${body}\n`;
}

function formatSecondsToGtfsTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function buildGtfsFiles(): Record<string, string> {
  const agencyCsv = toCsv(
    ["agency_id", "agency_name", "agency_url", "agency_timezone", "agency_lang"],
    [
      [
        "GATISUTRA_KTM",
        "GatiSutra Kathmandu Corridor",
        "https://gatisutra.example.np",
        "Asia/Kathmandu",
        "en",
      ],
    ],
  );

  const calendarCsv = toCsv(
    [
      "service_id",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
      "start_date",
      "end_date",
    ],
    [["WK_KTM", 1, 1, 1, 1, 1, 1, 1, "20260101", "20271231"]],
  );

  const stopsCsv = toCsv(
    ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type"],
    ALL_STOPS.map((stop) => [stop.id, stop.name, stop.lat, stop.lng, 0]),
  );

  const routesCsv = toCsv(
    [
      "route_id",
      "agency_id",
      "route_short_name",
      "route_long_name",
      "route_type",
      "route_color",
    ],
    NETWORK_ROUTES.map((route) => [
      route.id,
      "GATISUTRA_KTM",
      route.shortName,
      route.longName,
      3,
      route.color.replace(/^#/, ""),
    ]),
  );

  const tripRows: Array<Array<string | number>> = [];
  const stopTimeRows: Array<Array<string | number>> = [];
  const shapeRows: Array<Array<string | number>> = [];

  for (const route of NETWORK_ROUTES) {
    const shapeId = `SHAPE_${route.id}`;
    route.polyline.forEach(([lat, lng], idx) => {
      shapeRows.push([shapeId, lat, lng, idx + 1]);
    });

    const directions = [0, 1];
    for (const dir of directions) {
      const tripId = `${route.id}_D${dir}_01`;
      const headsign =
        dir === 0 ? `${route.longName} (Inbound)` : `${route.longName} (Outbound)`;
      tripRows.push([route.id, "WK_KTM", tripId, headsign, dir, shapeId]);

      const orderedStopIds =
        dir === 0 ? route.stopIds : [...route.stopIds].reverse();
      const baseDepartureSec = 6 * 3600 + dir * 900;

      orderedStopIds.forEach((stopId, seqIdx) => {
        const stopTimeSec = baseDepartureSec + seqIdx * 180;
        const formatted = formatSecondsToGtfsTime(stopTimeSec);
        stopTimeRows.push([tripId, formatted, formatted, stopId, seqIdx + 1]);
      });
    }
  }

  const tripsCsv = toCsv(
    [
      "route_id",
      "service_id",
      "trip_id",
      "trip_headsign",
      "direction_id",
      "shape_id",
    ],
    tripRows,
  );

  const stopTimesCsv = toCsv(
    ["trip_id", "arrival_time", "departure_time", "stop_id", "stop