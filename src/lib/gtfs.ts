import JSZip from "jszip";
import { ROUTE_POINTS, STOPS } from "@/lib/route";
import { BASE_SPEED_KPH } from "@/lib/simulation";

const AGENCY_ID = "GATISUTRA";
const ROUTE_ID = "RATNAPARK_JADIBUTI";
const ROUTE_SHORT_NAME = "RJ1";
const ROUTE_LONG_NAME = "Ratnapark - Jadibuti Corridor";
const SERVICE_ID = "WEEKDAY";
const SHAPE_ID_OUTBOUND = "RJ1_SHAPE_OUT";
const TRIP_ID_OUTBOUND = "RJ1_OUT_01";
const TRIP_ID_INBOUND = "RJ1_IN_01";

/** First departure at 06:00:00 (21600s), 5 min between stops. */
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
    STOPS.map((stop, i) => [
      `S${String(stop.id).padStart(2, "0")}`,
      `RJ1-${String(i + 1).padStart(2, "0")}`,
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
    [[ROUTE_ID, AGENCY_ID, ROUTE_SHORT_NAME, ROUTE_LONG_NAME, 3]],
  );
}

function buildTripsTxt(): string {
  return toCsv(
    [
      "route_id",
      "service_id",
      "trip_id",
      "trip_headsign",
      "direction_id",
      "shape_id",
    ],
    [
      [ROUTE_ID, SERVICE_ID, TRIP_ID_OUTBOUND, "Jadibuti", 0, SHAPE_ID_OUTBOUND],
      [ROUTE_ID, SERVICE_ID, TRIP_ID_INBOUND, "Ratnapark", 1, SHAPE_ID_OUTBOUND],
    ],
  );
}

function buildStopTimesTxt(): string {
  const stopsAsc = STOPS;
  const stopsDesc = [...STOPS].reverse();
  const rows: (string | number)[][] = [];

  stopsAsc.forEach((stop, i) => {
    const t = secondsToGtfsTime(FIRST_DEPARTURE_S + i * SCHEDULED_TRAVEL_TIME_S);
    rows.push([
      TRIP_ID_OUTBOUND,
      i + 1,
      t,
      t,
      `S${String(stop.id).padStart(2, "0")}`,
      1,
    ]);
  });

  stopsDesc.forEach((stop, i) => {
    const t = secondsToGtfsTime(FIRST_DEPARTURE_S + i * SCHEDULED_TRAVEL_TIME_S);
    rows.push([
      TRIP_ID_INBOUND,
      i + 1,
      t,
      t,
      `S${String(stop.id).padStart(2, "0")}`,
      1,
    ]);
  });

  return toCsv(
    [
      "trip_id",
      "stop_sequence",
      "arrival_time",
      "departure_time",
      "stop_id",
      "timepoint",
    ],
    rows,
  );
}

function buildShapesTxt(): string {
  return toCsv(
    ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"],
    ROUTE_POINTS.map(([lat, lng], i) => [
      SHAPE_ID_OUTBOUND,
      lat.toFixed(6),
      lng.toFixed(6),
      i + 1,
    ]),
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
  link.download = "gatisutra_gtfs.zip";
  link.click();
  URL.revokeObjectURL(url);
}

export const GTFS_ROUTE_SHAPE = ROUTE_POINTS;
export const GTFS_BASE_SPEED_KPH = BASE_SPEED_KPH;