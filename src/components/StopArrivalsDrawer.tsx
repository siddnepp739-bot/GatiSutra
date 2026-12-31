import { useEffect, useMemo, useState } from "react";
import {
  ALL_STOPS,
  NETWORK_ROUTES,
  haversineMeters,
  type LatLngTuple,
  type NetworkRoute,
} from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";

interface StopArrivalsDrawerProps {
  buses: BusSnapshot[];
  referenceCoords: LatLngTuple | null;
  speedFactor: number;
  selectedStopId?: string;
  onSelectStopId?: (stopId: string) => void;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type CrowdLevel = "seats" | "standing" | "full";

interface ArrivalBusInfo {
  bus: BusSnapshot;
  distM: number;
  etaMin: number;
  crowd: CrowdLevel;
}

interface RouteGroup {
  key: string;
  route: NetworkRoute | null;
  routeLabel: string;
  routeColor: string;
  headsign: string;
  arrivals: ArrivalBusInfo[];
}

const FAV_STORAGE_KEY = "gatisutra_fav_stops";

function getCrowdLevel(busId: number, speedKph: number): CrowdLevel {
  const score = (busId * 37 + Math.round(speedKph)) % 10;
  if (score <= 4) return "seats";
  if (score <= 7) return "standing";
  return "full";
}

function getCrowdStyles(crowd: CrowdLevel) {
  if (crowd === "seats") {
    return {
      dot: "bg-emerald-500",
      pill: "border-emerald-200 bg-emerald-50 text-emerald-900",
      label: "Seats",
    };
  }
  if (crowd === "standing") {
    return {
      dot: "bg-amber-500",
      pill: "border-amber-200 bg-amber-50 text-amber-900",
      label: "Standing",
    };
  }
  return {
    dot: "bg-rose-500",
    pill: "border-rose-200 bg-rose-50 text-rose-900",
    label: "Full",
  };
}

function formatEta(etaMin: number) {
  return etaMin <= 1 ? "Arr" : `${etaMin}m`;
}

function speakArrivalSummary(stopName: string, firstGroup?: RouteGroup) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const firstArrival = firstGroup?.arrivals[0];
  const text =
    firstGroup && firstArrival
      ? `At ${stopName}, next bus on ${firstGroup.routeLabel} toward ${firstGroup.headsign} ${
          firstArrival.etaMin <= 1
            ? "is arriving now"
            : `arrives in about ${firstArrival.etaMin} minutes`
        }.`
      : `At ${stopName}, no buses are currently approaching.`;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.96;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export default function StopArrivalsDrawer({
  buses,
  referenceCoords,
  speedFactor,
  selectedStopId: controlledStopId,
  onSelectStopId,
  isOpen: controlledOpen,
  onOpenChange,
}: StopArrivalsDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [internalStopId, setInternalStopId] = useState<string>("S10");
  const [expandedRouteKey, setExpandedRouteKey] = useState<string | null>(null);
  const [favStopIds, setFavStopIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : ["S10", "S01"];
    } catch {
      return ["S10", "S01"];
    }
  });

  const isOpen = controlledOpen ?? internalOpen;
  const setIsOpen = (val: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof val === "function" ? val(isOpen) : val;
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };

  const selectedStopId = controlledStopId ?? internalStopId;
  const setSelectedStopId = (id: string) => {
    if (onSelectStopId) onSelectStopId(id);
    else setInternalStopId(id);
  };

  useEffect(() => {
    try {
      localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(favStopIds));
    } catch {
      // ignore storage quota errors
    }
  }, [favStopIds]);

  const sortedStops = useMemo(() => {
    const anchor: LatLngTuple = referenceCoords ?? [27.6939, 85.2816];
    return ALL_STOPS.map((stop) => ({
      stop,
      distM: Math.round(haversineMeters(anchor, [stop.lat, stop.lng])),
    })).sort((a, b) => a.distM - b.distM);
  }, [referenceCoords]);

  const selectedStop = useMemo(
    () => ALL_STOPS.find((s) => s.id === selectedStopId) ?? ALL_STOPS[0],
    [selectedStopId],
  );

  const isSelectedFav = favStopIds.includes(selectedStop.id);

  const toggleFavorite = (stopId: string) => {
    setFavStopIds((prev) =>
      prev.includes(stopId)
        ? prev.filter((id) => id !== stopId)
        : [stopId, ...prev],
    );
  };

  const { routeGroups, nextOverall } = useMemo(() => {
    const stopCoords: LatLngTuple = [selectedStop.lat, selectedStop.lng];
    const groupsMap = new Map<string, RouteGroup>();

    for (const bus of buses) {
      const distM = haversineMeters([bus.lat, bus.lng], stopCoords);
      const speedKph = Math.max(12, bus.speedKph || 26 * speedFactor);
      const etaMin = Math.max(1, Math.round(distM / (speedKph / 3.6) / 60));

      const headingRad = ((bus.headingDeg ?? 0) * Math.PI) / 180;
      const aheadCoords: LatLngTuple = [
        bus.lat + Math.cos(headingRad) * 0.0025,
        bus.lng + Math.sin(headingRad) * 0.0025,
      ];
      const aheadDistM = haversineMeters(aheadCoords, stopCoords);
      const isApproaching = aheadDistM < distM || distM < 260;

      if (!isApproaching) continue;

      const busRouteId = (bus as unknown as { routeId?: string }).routeId;
      const matchedRoute =
        NETWORK_ROUTES.find(
          (r) => r.id === busRouteId || r.color === bus.color,
        ) ?? null;

      const routeLabel = matchedRoute ? matchedRoute.shortName : `B${bus.id}`;
      const headsign =
        bus.direction === 1 ? "East / Outbound" : "West / City Center";
      const key = `${routeLabel}-${bus.direction}`;

      const info: ArrivalBusInfo = {
        bus,
        distM,
        etaMin,
        crowd: getCrowdLevel(bus.id, speedKph),
      };

      const existing = groupsMap.get(key);
      if (existing) {
        existing.arrivals.push(info);
      } else {
        groupsMap.set(key, {
          key,
          route: matchedRoute,
          routeLabel,
          routeColor: matchedRoute?.color ?? bus.color,
          headsign,
          arrivals: [info],
        });
      }
    }

    const groups = Array.from(groupsMap.values())
      .map((g) => ({
        ...g,
        arrivals: g.arrivals.sort((a, b) => a.etaMin - b.etaMin).slice(0, 3),
      }))
      .sort(
        (a, b) => (a.arrivals[0]?.etaMin ?? 99) - (b.arrivals[0]?.etaMin ?? 99),
      );

    return {
      routeGroups: groups,
      nextOverall: groups[0] ?? null,
    };
  }, [buses, selectedStop, speedFactor]);

  const totalApproaching = routeGroups.reduce(
    (sum, g) => sum + g.arrivals.length,
    0,
  );

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2.5 rounded-full border border-slate-700/80 bg-slate-950/95 px-3.5 py-2 text-white shadow-xl backdrop-blur transition hover:bg-slate-900"
        aria-expanded={isOpen}
        aria-label="Open Singapore-style bus arrivals drawer"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400 text-xs font-black text-slate-950">
          🚌
        </span>
        <div className="text-left leading-tight">
          <div className="text-[11px] font-extrabold tracking-tight">
            Arrivals · {totalApproaching} Near
          </div>
          <div className="text-[10px] text-slate-300">
            {nextOverall?.arrivals[0]
              ? `${nextOverall.routeLabel} · ${formatEta(nextOverall.arrivals[0].etaMin)}`
              : selectedStop.name}
          </div>
        </div>
        <span className="ml-1 text-[11px] text-slate-400">
          {isOpen ? "▾" : "▴"}
        </span>
      </button>

      {isOpen && (
        <div className="mb-2 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white/98 p-3 shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Bus Arrivals
              </div>
              <div className="text-[10px] text-slate-500">
                {referenceCoords
                  ? "Sorted by nearest GPS stop"
                  : "Tap any stop on the map or ★ pin"}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  speakArrivalSummary(selectedStop.name, nextOverall ?? undefined)
                }
                className="rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
                title="Speak next arrival"
              >
                🔊
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>
          </div>

          {favStopIds.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {favStopIds.map((id) => {
                const stop = ALL_STOPS.find((s) => s.id === id);
                if (!stop) return null;
                const active = stop.id === selectedStopId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSelectedStopId(stop.id);
                      setExpandedRouteKey(null);
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    ★ {stop.name}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mb-3 flex items-center gap-1.5">
            <select
              value={selectedStopId}
              onChange={(e) => {
                setSelectedStopId(e.target.value);
                setExpandedRouteKey(null);
              }}
              className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none"
            >
              {sortedStops.map(({ stop, distM }) => (
                <option key={stop.id} value={stop.id}>
                  {stop.name} · {distM} m
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => toggleFavorite(selectedStop.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                isSelectedFav
                  ? "border-amber-300 bg-amber-100 text-amber-700"
                  : "border-slate-200 bg-white text-slate-400 hover:text-amber-500"
              }`}
              title={isSelectedFav ? "Remove favorite" : "Pin stop as favorite"}
            >
              {isSelectedFav ? "★" : "☆"}
            </button>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {routeGroups.length === 0 ? (
              <div className="rounded-xl bg-slate-50 px-3 py-4 text-center text-[11px] font-medium text-slate-500">
                No buses currently approaching {selectedStop.name}.
              </div>
            ) : (
              routeGroups.map((group) => {
                const isExpanded = expandedRouteKey === group.key;
                const liveStopIds = new Set(
                  group.arrivals.map((a) => a.bus.nearestStop.id),
                );
                const anyHolding = group.arrivals.some((a) => a.bus.isHolding);

                return (
                  <div
                    key={group.key}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRouteKey(isExpanded ? null : group.key)
                      }
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-extrabold text-white"
                            style={{ backgroundColor: group.routeColor }}
                          >
                            {group.routeLabel}
                          </span>
                          <span className="truncate text-[11px] font-bold text-slate-900">
                            {group.headsign}
                          </span>
                          {anyHolding && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
                              Spacing
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {isExpanded ? "Hide corridor ▴" : "View corridor ▾"}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {group.arrivals.map((arr) => {
                          const crowdStyle = getCrowdStyles(arr.crowd);
                          return (
                            <div
                              key={arr.bus.id}
                              className={`flex flex-col items-center rounded-lg border px-2 py-1 leading-none ${crowdStyle.pill}`}
                              title={`Bus B${arr.bus.id} · ${crowdStyle.label} · ${Math.round(arr.distM)} m`}
                            >
                              <span className="text-[11px] font-extrabold">
                                {formatEta(arr.etaMin)}
                              </span>
                              <span
                                className={`mt-1 h-1.5 w-1.5 rounded-full ${crowdStyle.dot}`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </button>

                    {isExpanded && group.route && (
                      <div className="border-t border-slate-100 bg-slate-50/80 px-3 py-2">
                        <div className="space-y-1.5 border-l-2 border-slate-300 pl-3">
                          {group.route.stopIds.map((stopId) => {
                            const stop = ALL_STOPS.find((s) => s.id === stopId);
                            if (!stop) return null;
                            const isHere = stop.id === selectedStop.id;
                            const hasBus = liveStopIds.has(stop.id);
                            return (
                              <div
                                key={stopId}
                                className="relative flex items-center justify-between text-[11px]"
                              >
                                <span
                                  className={`absolute -left-[17px] h-2.5 w-2.5 rounded-full border-2 border-white ${
                                    isHere
                                      ? "bg-slate-900 ring-2 ring-slate-300"
                                      : "bg-slate-400"
                                  }`}
                                />
                                <span
                                  className={
                                    isHere
                                      ? "font-extrabold text-slate-950"
                                      : "font-medium text-slate-600"
                                  }
                                >
                                  {stop.name}
                                  {isHere ? " (You)" : ""}
                                </span>
                                {hasBus && (
                                  <span
                                    className="rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white"
                                    style={{ backgroundColor: group.routeColor }}
                                  >
                                    🚌 Here
                                  </span>
                                )}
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

          <div className="mt-2.5 flex items-center justify-center gap-3 border-t border-slate-100 pt-2 text-[10px] font-semibold text-slate-500">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Seats
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Standing
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              Full
            </span>
          </div>
        </div>
      )}
    </div>
  );
}