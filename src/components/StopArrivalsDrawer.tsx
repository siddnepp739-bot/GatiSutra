import { useMemo, useState } from "react";
import { ALL_STOPS, haversineMeters, type LatLngTuple } from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";

interface StopArrivalsDrawerProps {
  buses: BusSnapshot[];
  referenceCoords: LatLngTuple | null;
  speedFactor: number;
}

function speakArrivalSummary(
  stopName: string,
  comingCount: number,
  nextBusId?: number,
  nextEtaMin?: number,
) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const text =
    nextBusId && nextEtaMin
      ? `At ${stopName}, ${comingCount} buses approaching. Next is Bus B${nextBusId} in about ${nextEtaMin} minutes.`
      : `At ${stopName}, checking live bus arrivals.`;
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
  const [selectedStopId, setSelectedStopId] = useState<string>("S10"); // Kalanki default

  const selectedStop = useMemo(
    () => ALL_STOPS.find((s) => s.id === selectedStopId) ?? ALL_STOPS[0],
    [selectedStopId],
  );

  const { coming, going } = useMemo(() => {
    const stopCoords: LatLngTuple = [selectedStop.lat, selectedStop.lng];

    const enriched = buses.map((bus) => {
      const distM = haversineMeters([bus.lat, bus.lng], stopCoords);
      const speedKph = Math.max(12, bus.speedKph || 28 * speedFactor);
      const etaMin = Math.max(1, Math.round(distM / (speedKph / 3.6) / 60));

      // Compare current distance against distance slightly ahead along bus heading
      const headingRad = ((bus.headingDeg ?? 0) * Math.PI) / 180;
      const aheadCoords: LatLngTuple = [
        bus.lat + Math.cos(headingRad) * 0.0025,
        bus.lng + Math.sin(headingRad) * 0.0025,
      ];
      const aheadDistM = haversineMeters(aheadCoords, stopCoords);
      const isApproaching = aheadDistM < distM || distM < 220;

      const headsign =
        bus.direction === 1 ? "Toward Jadibuti / East" : "Toward Ratnapark / West";

      return { bus, distM, etaMin, isApproaching, headsign };
    });

    const comingList = enriched
      .filter((item) => item.isApproaching)
      .sort((a, b) => a.etaMin - b.etaMin);

    const goingList = enriched
      .filter((item) => !item.isApproaching)
      .sort((a, b) => a.distM - b.distM);

    return { coming: comingList, going: goingList };
  }, [buses, selectedStop, speedFactor]);

  const nextBus = coming[0];

  return (
    <div className="pointer-events-auto fixed bottom-3 left-3 z-[1150]">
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
            Buses · {coming.length} Coming
          </div>
          <div className="text-[10px] text-slate-300">
            {nextBus ? `B${nextBus.bus.id} ~${nextBus.etaMin}m` : selectedStop.name}
          </div>
        </div>
        <span className="ml-1 text-[11px] text-slate-400">
          {isOpen ? "▾" : "▴"}
        </span>
      </button>

      {/* Compact Popover Drawer */}
      {isOpen && (
        <div className="mb-2 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white/98 p-3 shadow-2xl backdrop-blur">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Stop Arrivals & Bus Info
              </div>
              <div className="text-[10px] text-slate-500">
                {referenceCoords ? "Live GPS context active" : "Select stop to inspect"}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  speakArrivalSummary(
                    selectedStop.name,
                    coming.length,
                    nextBus?.bus.id,
                    nextBus?.etaMin,
                  )
                }
                className="rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
                title="Speak arrival summary"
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

          <select
            value={selectedStopId}
            onChange={(e) => setSelectedStopId(e.target.value)}
            className="mb-3 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            {ALL_STOPS.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.name}
              </option>
            ))}
          </select>

          <div className="max-h-72 space-y-3 overflow-y-auto pr-0.5">
            {/* Coming Buses */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                <span>Coming to Stop</span>
                <span>{coming.length}</span>
              </div>
              {coming.length === 0 ? (
                <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                  No buses currently approaching.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {coming.map(({ bus, etaMin, distM, headsign }) => (
                    <div
                      key={bus.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-7 min-w-10 items-center justify-center gap-1 rounded-full px-2 text-[11px] font-extrabold text-white"
                          style={{ backgroundColor: bus.color }}
                        >
                          🚌 B{bus.id}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {headsign}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {Math.round(distM)} m · {bus.speedKph} km/h
                            {bus.isHolding ? " · Holding" : ""}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-extrabold text-emerald-700">
                          ~{etaMin}m
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Going / Departing Buses */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Going / Away</span>
                <span>{going.length}</span>
              </div>
              {going.length === 0 ? (
                <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                  No departing buses in range.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {going.map(({ bus, distM, headsign }) => (
                    <div
                      key={bus.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-7 min-w-10 items-center justify-center gap-1 rounded-full px-2 text-[11px] font-extrabold text-white opacity-90"
                          style={{ backgroundColor: bus.color }}
                        >
                          🚌 B{bus.id}
                        </span>
                        <div>
                          <div className="text-xs font-semibold text-slate-800">
                            {headsign}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {Math.round(distM)} m away · {bus.speedKph} km/h
                          </div>
                        </div>
                      </div>
                      <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        Going
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}