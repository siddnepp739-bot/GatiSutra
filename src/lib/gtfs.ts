import JSZip from "jszip";
import { ROUTE_POINTS, STOPS } from "@/lib/route";
import { BASE_SPEED_KPH } from "@/lib/simulation";

const AGENCY_ID = "GATISUTRA";
const ROUTE_ID = "RATNAPARK_JADIBUTI";
const ROUTE_SHORT_NAME = "RJ1";
const ROUTE_LONG_NAME = "Ratnapark - Jadibuti Corridor";
const SERVICE_ID = "WEEKDAY";
const TRIP_ID_OUTBOUND = "RJ1_OUT_01";
const TRIP_ID_INBOUND = "RJ1_IN_01";

/** Average dwell + traffic allowance per stop, in seconds. */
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
    ["route_id", "service_id", "trip_id", "trip_headsign", "direction_id"],
    [
      [ROUTE_ID, SERVICE_ID, TRIP_ID_OUTBOUND, "Jadibuti", 0],
      [ROUTE_ID, SERVICE_ID, TRIP_ID_INBOUND, "Ratnapark", 1],
    ],
  );
}

function buildStopTimesTxt(): string {
  const stopsAsc = STOPS;
  const stopsDesc = [...STOPS].reverse();
  const rows: (string | number)[][] = [];
  stopsAsc.forEach((stop, i) => {
    rows.push([
      TRIP_ID_OUTBOUND,
      i === 0 ? 1 : 0,
      i === stopsAsc.length - 1 ? 1 : 0,
      `S${String(stop.id).padStart(2, "0")}`,
      secondsToGtfsTime(i * SCHEDULED_TRAVEL_TIME_S),
      secondsToGtfsTime(i * SCHEDULED_TRAVEL_TIME_S),
    ]);
  });
  stopsDesc.forEach((stop, i) => {
    rows.push([
      TRIP_ID_INBOUND,
      i === 0 ? 1 : 0,
      i === stopsDesc.length - 1 ? 1 : 0,
      `S${String(stop.id).padStart(2, "0")}`,
      secondsToGtfsTime(i * SCHEDULED_TRAVEL_TIME_S),
      secondsToGtfsTime(i * SCHEDULED_TRAVEL_TIME_S),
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

export async function downloadGtfsZip(): Promise<void> {
  const zip = new JSZip();
  zip.file("stops.txt", buildStopsTxt());
  zip.file("routes.txt", buildRoutesTxt());
  zip.file("trips.txt", buildTripsTxt());
  zip.file("stop_times.txt", buildStopTimesTxt());
  zip.file(
    "agency.txt",
    toCsv(
      [
        "agency_id",
        "agency_name",
        "agency_url",
        "agency_timezone",
        "agency_lang",
      ],
      [[AGENCY_ID, "GatiSutra Transit", "https://gatisutra.example", "Asia/Kathmandu", "en"]],
    ),
  );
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
