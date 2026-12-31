import { useMemo, useState } from "react";
import { ALL_STOPS } from "@/lib/network";
import type { StopArrivalEstimate } from "@/lib/simulation";

interface StopArrivalsDrawerProps {
  isOpen: boolean;
  selectedStopId: string | null;
  destinationStopId: string | null;
  arrivals: StopArrivalEstimate[];
  pinnedStopIds: string[];
  onSelectStop: (stopId: string | null) => void;
  onSelectDestination: (stopId: string | null) => void;
  onTogglePinStop: (stopId: string) => void;
  onClose: () => void;
}

const NEAR_METERS = 600;

export default function StopArrivalsDrawer({
  isOpen,
  selectedStopId,
  destinationStopId,
  arrivals,
  pinnedStopIds,
  onSelectStop,
  onSelectDestination,
  onTogglePinStop,
  onClose,
}: StopArrivalsDrawerProps) {
  const [query, setQuery] = useState("");
  const [nearAlertEnabled, setNearAlertEnabled] = useState(false);

  const filteredStops = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_STOPS;
    return ALL_STOPS.filter((s) => s.name.toLowerCase().includes(q));
  }, [query]);

  const nearestIncoming = useMemo(
    () => arrivals.find((a) => !a.isHolding && a.distanceMeters <= NEAR_METERS),
    [arrivals],
  );

  if (!isOpen) return null;

  const selectedStop = ALL_STOPS.find((s) => s.id === selectedStopId) ?? null;
  const destinationStop =
    ALL_STOPS.find((s) => s.id === destinationStopId) ?? null;

  const handleToggleAlert = () => {
    const next = !nearAlertEnabled;
    setNearAlertEnabled(next);
    if (
      next &&
      nearestIncoming &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(
        new SpeechSynthesisUtterance(
          `Bus ${nearestIncoming.busId} on ${nearestIncoming.routeId} is ${nearestIncoming.distanceMeters} meters away.`,
        ),
      );
    }
  };

  return (
    <aside
      className="fixed bottom-0 left-0 top-12 z-[1150] flex w-80 max-w-[92vw] flex-col border-r border-slate-200 bg-white text-[#0F172A] shadow-2xl"
      aria-label="Commuter Arrivals"
    >
      <div className="border-b border-slate-200 p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-extrabold">Arrivals</h2>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                SIMULATED
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {selectedStop
                ? destinationStop
                  ? `Approaching ${selectedStop.name} → ${destinationStop.name}`
                  : `Approaching ${selectedStop.name}`
                : "All fixed-corridor buses"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <div className="mt-2.5 space-y-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search stop (e.g. Kalanki, NAC)..."
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#10B981] focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">
                From Stop
              </label>
              <select
                value={selectedStopId ?? ""}
                onChange={(e) => onSelectStop(e.target.value || null)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
              >
                <option value="">All Buses</option>
                {filteredStops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">
                Going To
              </label>
              <select
                value={destinationStopId ?? ""}
                onChange={(e) => onSelectDestination(e.target.value || null)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
              >
                <option value="">Any Stop</option>
                {ALL_STOPS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {pinnedStopIds.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b border-slate-100 bg-slate-50 px-3 py-2">
          {pinnedStopIds.map((id) => {
            const s = ALL_STOPS.find((st) => st.id === id);
            if (!s) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectStop(id)}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  selectedStopId === id
                    ? "border-[#10B981] bg-[#10B981] text-slate-950"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                ★ {s.name}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        <button
          type="button"
          onClick={handleToggleAlert}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${
            nearAlertEnabled
              ? nearestIncoming
                ? "animate-pulse bg-rose-600 text-white"
                : "bg-[#10B981] text-slate-950"
              : "bg-[#0F172A] text-white hover:bg-slate-800"
          }`}
        >
          <span>
            {nearestIncoming
              ? `Bus B${nearestIncoming.busId} approaching (${nearestIncoming.distanceMeters} m)`
              : nearAlertEnabled
                ? "Near-Me Alert: Armed"
                : "Alert Me When Bus Is Near"}
          </span>
          <span>{nearAlertEnabled ? "ON" : "OFF"}</span>
        </button>

        {selectedStop && (
          <div className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-white">
            <span className="text-xs font-bold">{selectedStop.name}</span>
            <button
              type="button"
              onClick={() => onTogglePinStop(selectedStop.id)}
              className="text-xs font-bold text-[#10B981]"
            >
              {pinnedStopIds.includes(selectedStop.id) ? "★ Pinned" : "☆ Pin"}
            </button>
          </div>
        )}

        {arrivals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
            No simulated buses are currently approaching{" "}
            {selectedStop?.name ?? "this stop"}
            {destinationStop ? ` toward ${destinationStop.name}` : ""}.
          </div>
        ) : (
          arrivals.map((item) => (
            <div
              key={`${item.busId}-${item.routeId}-${item.direction}`}
              className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded px-2 py-0.5 text-[11px] font-extrabold text-white"
                    style={{ backgroundColor: item.color }}
                  >
                    B{item.busId} · {item.routeId}
                  </span>
                  <span className="text-xs font-bold text-slate-800">
                    → {item.terminalName}
                  </span>
                </div>
                <span className="text-xs font-extrabold text-[#0F172A]">
                  {item.isHolding
                    ? `HOLD ${item.holdRemainingSec}s`
                    : `${item.etaMinutes} min`}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                <span>{item.corridorLabel}</span>
                <span>{item.distanceMeters} m away</span>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}