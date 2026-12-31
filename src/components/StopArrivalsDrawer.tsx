import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_STOPS,
  NETWORK_ROUTES,
  haversineMeters,
  type LatLngTuple,
  type NetworkStop,
} from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";

interface StopArrivalsDrawerProps {
  buses: BusSnapshot[];
  referenceCoords: LatLngTuple | null;
  speedFactor: number;
}

type CrowdLevel = "seats" | "standing" | "limited";

interface Arrival {
  bus: BusSnapshot;
  distM: number;
  etaMin: number;
  crowd: CrowdLevel;
}

interface RouteArrivalGroup {
  key: string;
  shortName: string;
  longName: string;
  color: string;
  headsign: string;
  arrivals: Arrival[];
}

const FAV_STORAGE_KEY = "gatisutra_fav_stops";
const DEFAULT_STOP_ID = "S10"; // Kalanki
const RJ1_ROUTE = NETWORK_ROUTES[0];

const CROWD_STYLES: Record<CrowdLevel, { border: string; dot: string }> = {
  seats: { border: "border-emerald-400", dot: "bg-emerald-500" },
  standing: { border: "border-amber-400", dot: "bg-amber-500" },
  limited: { border: "border-rose-400", dot: "bg-rose-500" },
};

/** Deterministic simulated crowding from bus ID and current speed. */
function crowdForBus(bus: BusSnapshot): CrowdLevel {
  const bucket = (bus.id * 13 + Math.round(bus.speedKph * 7)) % 3;
  return bucket === 0 ? "seats" : bucket === 1 ? "standing" : "limited";
}

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAV_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]): void {
  try {
    window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable (private mode) — favorites last for this session only.
  }
}

function speakArrivalSummary(stopName: string, routeShortName: string, etaMin: number) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const text = `At ${stopName}, next bus on ${routeShortName} arrives in ${etaMin} minutes.`;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.98;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export default function StopArrivalsDrawer({
  buses,
  referenceCoords,
  speedFactor,
}: StopArrivalsDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string>(DEFAULT_STOP_ID);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(loadFavorites);
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);

  // Last seen distance to the selected stop per bus, to tell approaching from moving away.
  const prevDistRef = useRef<Map<number, number>>(new Map());
  const prevStopRef = useRef<string>(selectedStopId);

  const sortedStops = useMemo(() => {
    const origin: LatLngTuple = referenceCoords ?? [
      DEFAULT_REF_COORDS[0],
      DEFAULT_REF_COORDS[1],
    ];
    return [...ALL_STOPS]
      .map((stop) => ({
        stop,
        distM: Math.round(haversineMeters(origin, [stop.lat, stop.lng])),
      }))
      .sort((a, b) => a.distM - b.distM);
  }, [referenceCoords]);

  const selectedStop = useMemo(
    () => ALL_STOPS.find((s) => s.id === selectedStopId) ?? sortedStops[0].stop,
    [selectedStopId, sortedStops],
  );

  const selectedDistance = useMemo(
    () => sortedStops.find((s) => s.stop.id === selectedStop.id)?.distM ?? 0,
    [sortedStops, selectedStop],
  );

  const favoriteStops = useMemo(
    () =>
      favoriteIds
        .map((id) => sortedStops.find((s) => s.stop.id === id))
        .filter((s): s is { stop: NetworkStop; distM: number } => Boolean(s)),
    [favoriteIds, sortedStops],
  );

  const quickPillStops = useMemo(() => {
    const pills = [...favoriteStops];
    for (const entry of sortedStops) {
      if (pills.length >= 4) break;
      if (!pills.some((p) => p.stop.id === entry.stop.id)) pills.push(entry);
    }
    return pills;
  }, [favoriteStops, sortedStops]);

  const groups = useMemo<RouteArrivalGroup[]>(() => {
    if (prevStopRef.current !== selectedStop.id) {
      prevDistRef.current.clear();
      prevStopRef.current = selectedStop.id;
    }
    const stopCoords: LatLngTuple = [selectedStop.lat, selectedStop.lng];

    const arrivals: Arrival[] = [];
    for (const bus of buses) {
      const distM = haversineMeters([bus.lat, bus.lng], stopCoords);
      const prevDist = prevDistRef.current.get(bus.id);
      const approaching =
        bus.isHolding ||
        distM < 220 ||
        (prevDist !== undefined ? distM < prevDist - 1 : distM < 300);
      prevDistRef.current.set(bus.id, distM);
      if (!approaching) continue;

      const effectiveKph = Math.max(12, bus.speedKph || 28 * speedFactor);
      const etaMin = Math.max(1, Math.round(distM / (effectiveKph / 3.6) / 60));
      arrivals.push({ bus, distM, etaMin, crowd: crowdForBus(bus) });
    }
    arrivals.sort((a, b) => a.etaMin - b.etaMin || a.distM - b.distM);

    const headsign =
      buses.every((b) => b.direction !== 1) || arrivals.every((a) => a.bus.direction === -1)
        ? "Toward Ratnapark"
        : "Toward Jadibuti";
    const byHeadsign = new Map<string, Arrival[]>();
    for (const arrival of arrivals) {
      const key = arrival.bus.direction === 1 ? "Toward Jadibuti" : "Toward Ratnapark";
      const list = byHeadsign.get(key) ?? [];
      list.push(arrival);
      byHeadsign.set(key, list);
    }

    return [...byHeadsign.entries()]
      .map(([key, list]) => ({
        key,
        shortName: RJ1_ROUTE.shortName,
        longName: RJ1_ROUTE.longName,
        color: RJ1_ROUTE.color,
        headsign: key,
        arrivals: list.slice(0, 3),
      }))
      .sort((a, b) => a.arrivals[0].etaMin - b.arrivals[0].etaMin);
  }, [buses, selectedStop, speedFactor]);

  useEffect(() => {
    saveFavorites(favoriteIds);
  }, [favoriteIds]);

  const nextGroup = groups[0];
  const nextArrival = nextGroup?.arrivals[0];

  const toggleFavorite = (stopId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(stopId) ? prev.filter((id) => id !== stopId) : [...prev, stopId],
    );
  };

  const corridorStops = useMemo(
    () =>
      RJ1_ROUTE.stopIds
        .map((id) => ALL_STOPS.find((s) => s.id === id))
        .filter((s): s is NetworkStop => Boolean(s)),
    [],
  );

  const liveBusStopIds = useMemo(() => {
    const ids = new Set<string>();
    for (const bus of buses) {
      ids.add(`S${String(bus.nearestStop.id).padStart(2, "0")}`);
    }
    return ids;
  }, [buses]);

  return (
    <div className="pointer-events-auto relative">
      {/* Compact Bottom-Left Pill Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2.5 rounded-full border border-slate-700/80 bg-slate-950/95 px-3.5 py-2 text-white shadow-xl backdrop-blur transition hover:bg-slate-900"
        aria-expanded={isOpen}
        aria-label="Open stop bus arrivals and bus info"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-black text-slate-950">
          🚌
        </span>
        <div className="text-left leading-tight">
          <div className="text-[11px] font-extrabold tracking-tight">
            Buses · {groups.reduce((n, g) => n + g.arrivals.length, 0)} Coming
          </div>
          <div className="text-[10px] text-slate-300">
            {nextArrival
              ? `${nextGroup?.shortName} ~${nextArrival.etaMin <= 1 ? "Arr" : `${nextArrival.etaMin} min`}`
              : selectedStop.name}
          </div>
        </div>
        <span className="ml-1 text-[11px] text-slate-400">{isOpen ? "▾" : "▴"}</span>
      </button>

      {/* Arrivals Drawer */}
      {isOpen && (
        <div className="mb-2 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white/98 p-3 shadow-2xl backdrop-blur">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-900">Bus Arrivals</div>
              <div className="truncate text-[10px] text-slate-500">
                {referenceCoords ? "Live GPS context active" : "Nearest stops from Kalanki"}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  nextArrival &&
                  nextGroup &&
                  speakArrivalSummary(selectedStop.name, nextGroup.shortName, Math.max(1, nextArrival.etaMin))
                }
                disabled={!nextArrival}
                className="rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-40"
                title="Speak next arrival"
              >
                🔊
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
                aria-label="Close arrivals"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Selected stop + favorite toggle */}
          <div className="mb-2 flex items-center gap-2">
            <div className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <div className="truncate text-xs font-bold text-slate-900">
                {selectedStop.name} · {selectedDistance} m
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleFavorite(selectedStop.id)}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm transition ${
                favoriteIds.includes(selectedStop.id)
                  ? "border-amber-300 bg-amber-50 text-amber-500"
                  : "border-slate-200 bg-white text-slate-300 hover:text-amber-400"
              }`}
              aria-pressed={favoriteIds.includes(selectedStop.id)}
              aria-label={favoriteIds.includes(selectedStop.id) ? "Remove from saved stops" : "Save this stop"}
              title={favoriteIds.includes(selectedStop.id) ? "Remove from saved stops" : "Save this stop"}
            >
              {favoriteIds.includes(selectedStop.id) ? "★" : "☆"}
            </button>
          </div>

          {/* Quick-select pills: saved stops first */}
          {quickPillStops.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {quickPillStops.map(({ stop, distM }) => (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => setSelectedStopId(stop.id)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                    stop.id === selectedStop.id
                      ? "border-sky-500 bg-sky-50 text-sky-700"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
                  }`}
                >
                  {favoriteIds.includes(stop.id) ? "★ " : ""}
                  {stop.name} · {distM} m
                </button>
              ))}
            </div>
          )}

          {/* Stop selector, nearest first */}
          <select
            value={selectedStop.id}
            onChange={(e) => setSelectedStopId(e.target.value)}
            className="mb-3 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none"
            aria-label="Choose stop"
          >
            {sortedStops.map(({ stop, distM }) => (
              <option key={stop.id} value={stop.id}>
                {stop.name} · {distM} m
              </option>
            ))}
          </select>

          {/* Stacked arrival cards, grouped by route/headsign */}
          <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {groups.length === 0 ? (
              <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                No buses on the way right now. Live times appear as buses approach.
              </div>
            ) : (
              groups.map((group) => {
                const isExpanded = expandedGroupKey === group.key;
                return (
                  <div
                    key={group.key}
                    className={`overflow-hidden rounded-xl border bg-white transition-colors ${
                      isExpanded ? "border-sky-300" : "border-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedGroupKey(isExpanded ? null : group.key)}
                      className="w-full px-2.5 py-2 text-left"
                      aria-expanded={isExpanded}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="flex h-6 shrink-0 items-center justify-center rounded-md px-1.5 text-[10px] font-extrabold text-white"
                            style={{ backgroundColor: group.color }}
                          >
                            {group.shortName}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900">
                              {group.headsign}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {group.arrivals[0].bus.isHolding ? "Spacing" : "On the way"}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {isExpanded ? "▾" : "▴"}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {group.arrivals.map(({ bus, etaMin, crowd }) => (
                          <span
                            key={bus.id}
                            className={`flex items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ${CROWD_STYLES[crowd].border}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${CROWD_STYLES[crowd].dot}`} />
                            {etaMin <= 1 ? "Arr" : `${etaMin} min`}
                          </span>
                        ))}
                      </div>
                    </button>

                    {/* Expanded corridor strip */}
                    {isExpanded && (
                      <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-2">
                        <div className="space-y-0">
                          {corridorStops.map((stop, idx) => {
                            const isSel = stop.id === selectedStop.id;
                            const hasLiveBus = liveBusStopIds.has(stop.id);
                            return (
                              <div key={stop.id} className="flex items-stretch gap-2">
                                <div className="flex w-3 flex-col items-center">
                                  {idx > 0 && <div className="h-1 w-0.5 bg-slate-300" />}
                                  <div
                                    className={`h-2 w-2 rounded-full border ${
                                      isSel
                                        ? "border-sky-600 bg-sky-500"
                                        : "border-slate-400 bg-white"
                                    }`}
                                  />
                                  {idx < corridorStops.length - 1 && (
                                    <div className="min-h-3 w-0.5 flex-1 bg-slate-300" />
                                  )}
                                </div>
                                <div
                                  className={`flex min-h-5 flex-1 items-center gap-1.5 pb-0.5 text-[10px] ${
                                    idx === corridorStops.length - 1 ? "pb-0" : ""
                                  }`}
                                >
                                  <span
                                    className={`font-semibold ${
                                      isSel ? "text-sky-700" : "text-slate-600"
                                    }`}
                                  >
                                    {stop.name}
                                  </span>
                                  {hasLiveBus && <span aria-label="Bus here">🚌</span>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Crowding legend */}
          <div className="mt-2.5 flex items-center justify-center gap-3 border-t border-slate-100 pt-2 text-[9px] font-semibold text-slate-500">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Seats
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Standing
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Full
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Kalanki fallback origin, used when no live reference position is available. */
const DEFAULT_REF_COORDS: LatLngTuple = [27.6933, 85.2816];
