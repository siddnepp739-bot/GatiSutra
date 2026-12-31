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
    ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"],
    stopTimeRows,
  );

  const shapesCsv = toCsv(
    ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"],
    shapeRows,
  );

  return {
    "agency.txt": agencyCsv,
    "calendar.txt": calendarCsv,
    "stops.txt": stopsCsv,
    "routes.txt": routesCsv,
    "trips.txt": tripsCsv,
    "stop_times.txt": stopTimesCsv,
    "shapes.txt": shapesCsv,
  };
}

export function validateGtfsFiles(
  files: Record<string, string>,
): GtfsValidationResult {
  const requiredHeaders: Record<string, string[]> = {
    "agency.txt": ["agency_id", "agency_name", "agency_timezone"],
    "calendar.txt": ["service_id", "start_date", "end_date"],
    "stops.txt": ["stop_id", "stop_name", "stop_lat", "stop_lon"],
    "routes.txt": ["route_id", "route_short_name", "route_type"],
    "trips.txt": ["route_id", "service_id", "trip_id"],
    "stop_times.txt": [
      "trip_id",
      "arrival_time",
      "departure_time",
      "stop_id",
      "stop_sequence",
    ],
    "shapes.txt": ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"],
  };

  const errors: string[] = [];

  const countDataRows = (filename: string): number => {
    const content = files[filename];
    if (!content) {
      errors.push(`Missing ${filename}`);
      return 0;
    }
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      errors.push(`${filename} has no data rows`);
      return 0;
    }
    const headerSet = new Set(lines[0].split(",").map((h) => h.trim()));
    for (const req of requiredHeaders[filename] ?? []) {
      if (!headerSet.has(req)) {
        errors.push(`${filename} missing required column: ${req}`);
      }
    }
    return lines.length - 1;
  };

  const counts = {
    stops: countDataRows("stops.txt"),
    routes: countDataRows("routes.txt"),
    trips: countDataRows("trips.txt"),
    stopTimes: countDataRows("stop_times.txt"),
    shapes: countDataRows("shapes.txt"),
  };

  countDataRows("agency.txt");
  countDataRows("calendar.txt");

  return {
    valid: errors.length === 0,
    errors,
    counts,
  };
}

export async function downloadGtfsZip(): Promise<GtfsValidationResult> {
  const files = buildGtfsFiles();
  const validation = validateGtfsFiles(files);

  if (!validation.valid) {
    throw new Error(
      `GTFS validation failed: ${validation.errors.join("; ")}`,
    );
  }

  const zip = new JSZip();
  for (const [filename, content] of Object.entries(files)) {
    zip.file(filename, content);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "gatisutra_gtfs_network.zip";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  return validation;
}