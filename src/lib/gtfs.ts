import JSZip from "jszip";
import { ALL_STOPS, NETWORK_ROUTES, STOPS_BY_ID } from "@/lib/network";
import { BASE_SPEED_KPH } from "@/lib/simulation";

const AGENCY_ID = "GATISUTRA";
const SERVICE_ID = "WEEKDAY";
const FIRST_DEPARTURE_S = 6 * 3600;
const SCHEDULED_TRAVEL_TIME_S = 300;

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function toCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsv(String(cell))).join(","))
    .join("\r\n");
}

function secondsToGtfsTime(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600) % 24;
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function buildAgencyTxt(): string {
  return toCsv(
    [
      "agency_id",
      "agency_name",
      "agency_url",
      "agency_timezone",
      "agency_lang",
    ],
    [
      [
        AGENCY_ID,
        "GatiSutra Transit",
        "https://gatisutra.example",
        "Asia/Kathmandu",
        "en",
      ],
    ],
  );
}

function buildCalendarTxt(): string {
  return toCsv(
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
    [[SERVICE_ID, 1, 1, 1, 1, 1, 1, 1, "20260101", "20261231"]],
  );
}

function buildStopsTxt(): string {
  return toCsv(
    [
      "stop_id",
      "stop_code",
      "stop_name",
      "stop_lat",
      "stop_lon",
      "location_type",
    ],
    ALL_STOPS.map((stop, i) => [
      stop.id,
      `KTM-${String(i + 1).padStart(2, "0")}`,
      stop.name,
      stop.lat.toFixed(6),
      stop.lng.toFixed(6),
      0,
    ]),
  );
}

function buildRoutesTxt(): string {
  return toCsv(
    [
      "route_id",
      "agency_id",
      "route_short_name",
      "route_long_name",
      "route_type",
    ],
    NETWORK_ROUTES.map((r) => [r.id, AGENCY_ID, r.shortName, r.longName, 3]),
  );
}

function buildTripsTxt(): string {
  const rows: (string | number)[][] = [];
  for (const r of NETWORK_ROUTES) {
    const lastStop = STOPS_BY_ID[r.stopIds[r.stopIds.length - 1]]?.name ?? r.longName;
    const firstStop = STOPS_BY_ID[r.stopIds[0]]?.name ?? r.longName;
    rows.push([r.id, SERVICE_ID, `${r.shortName}_OUT_01`, lastStop, 0, `${r.shortName}_SHAPE`]);
    rows.push([r.id, SERVICE_ID, `${r.shortName}_IN_01`, firstStop, 1, `${r.shortName}_SHAPE`]);
  }
  return toCsv(
    ["route_id", "service_id", "trip_id", "trip_headsign", "direction_id", "shape_id"],
    rows,
  );
}

function buildStopTimesTxt(): string {
  const rows: (string | number)[][] = [];
  for (const r of NETWORK_ROUTES) {
    r.stopIds.forEach((stopId, i) => {
      const t = secondsToGtfsTime(FIRST_DEPARTURE_S + i * SCHEDULED_TRAVEL_TIME_S);
      rows.push([`${r.shortName}_OUT_01`, i + 1, t, t, stopId, 1]);
    });
    [...r.stopIds].reverse().forEach((stopId, i) => {
      const t = secondsToGtfsTime(FIRST_DEPARTURE_S + i * SCHEDULED_TRAVEL_TIME_S);
      rows.push([`${r.shortName}_IN_01`, i + 1, t, t, stopId, 1]);
    });
  }
  return toCsv(
    ["trip_id", "stop_sequence", "arrival_time", "departure_time", "stop_id", "timepoint"],
    rows,
  );
}

function buildShapesTxt(): string {
  const rows: (string | number)[][] = [];
  for (const r of NETWORK_ROUTES) {
    r.polyline.forEach(([lat, lng], i) => {
      rows.push([`${r.shortName}_SHAPE`, lat.toFixed(6), lng.toFixed(6), i + 1]);
    });
  }
  return toCsv(
    ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"],
    rows,
  );
}

export async function downloadGtfsZip(): Promise<void> {
  const zip = new JSZip();
  zip.file("agency.txt", buildAgencyTxt());
  zip.file("calendar.txt", buildCalendarTxt());
  zip.file("stops.txt", buildStopsTxt());
  zip.file("routes.txt", buildRoutesTxt());
  zip.file("trips.txt", buildTripsTxt());
  zip.file("stop_times.txt", buildStopTimesTxt());
  zip.file("shapes.txt", buildShapesTxt());

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "gatisutra_gtfs_network.zip";
  link.click();
  URL.revokeObjectURL(url);
}

export const GTFS_BASE_SPEED_KPH = BASE_SPEED_KPH;