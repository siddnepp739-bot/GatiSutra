import { useMemo } from "react";
import { validateGtfsFiles, buildGtfsFiles } from "@/lib/gtfs";
import type { BunchedPair } from "@/lib/headway";
import {
  CONDITIONS,
  type BusSnapshot,
  type ConditionId,
} from "@/lib/simulation";

interface SidebarProps {
  buses: BusSnapshot[];
  bunchedPairs: BunchedPair[];
  isRunning: boolean;
  condition: ConditionId;
  onConditionChange: (condition: ConditionId) => void;
  onDownloadGtfs: () => void;
  isExporting: boolean;
  demoBoostActive: boolean;
  onToggleDemoBoost: () => void;
  onToggleRun: () => void;
  onReset: () => void;
  onApplyHold: (busId: number) => void;
  onVoiceAlert: (pair: BunchedPair) => void;
}

export default function Sidebar({
  buses,
  bunchedPairs,
  isRunning,
  condition,
  onConditionChange,
  onDownloadGtfs,
  isExporting,
  demoBoostActive,
  onToggleDemoBoost,
  onToggleRun,
  onReset,
  onApplyHold,
  onVoiceAlert,
}: SidebarProps) {
  const gtfsCheck = useMemo(() => {
    const files = buildGtfsFiles();
    return validateGtfsFiles(files);
  }, []);

  const holdingBuses = useMemo(
    () => buses.filter((b) => b.isHolding),
    [buses],
  );

  return (
    <div className="space-y-4 p-3 text-slate-900">
      {/* Playback & Demo Controls */}
      <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            Simulation Controls
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              isRunning
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {isRunning ? "Running" : "Paused"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onToggleRun}
            className="rounded-lg bg-slate-900 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
          >
            {isRunning ? "Pause" : "Resume"}
          </button>
          <button
            type="button"
            onClick={onToggleDemoBoost}
            className={`rounded-lg border py-1.5 text-[11px] font-bold ${
              demoBoostActive
                ? "border-rose-300 bg-rose-100 text-rose-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {demoBoostActive ? "Boost: ON" : "Demo Boost"}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        </div>

        <div className="mt-2.5">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Corridor Condition
          </label>
          <div className="grid grid-cols-3 gap-1">
            {CONDITIONS.map((cond) => {
              const active = cond.id === condition;
              return (
                <button
                  key={cond.id}
                  type="button"
                  onClick={() => onConditionChange(cond.id)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                    active
                      ? "border-sky-600 bg-sky-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {cond.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bunching Pairs & Dispatch Hold */}
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-900">
            Bunching Alerts
          </h3>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              bunchedPairs.length > 0
                ? "bg-rose-100 text-rose-700"
                : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {bunchedPairs.length} Active
          </span>
        </div>

        {bunchedPairs.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
            Headways are balanced. Toggle <span className="font-semibold">Demo Boost</span> or <span className="font-semibold">Auto-Hold</span> to test spacing recovery.
          </p>
        ) : (
          <div className="space-y-2">
            {bunchedPairs.map((pair) => (
              <div
                key={`${pair.leaderId}-${pair.trailerId}`}
                className="rounded-lg border border-rose-200 bg-rose-50/70 p-2"
              >
                <div className="text-[11px] font-bold text-rose-900">
                  B{pair.trailerId} trailing B{pair.leaderId}
                </div>
                <div className="text-[10px] text-rose-700">
                  Hold point: {pair.holdStopName}
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyHold(pair.trailerId)}
                    className="flex-1 rounded-md bg-rose-700 py-1 text-[10px] font-bold text-white hover:bg-rose-800"
                  >
                    Hold B{pair.trailerId}
                  </button>
                  <button
                    type="button"
                    onClick={() => onVoiceAlert(pair)}
                    className="rounded-md border border-rose-300 bg-white px-2 py-1 text-[10px] font-bold text-rose-800 hover:bg-rose-100"
                    title="Send voice hold alert"
                  >
                    🔊
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Fleet & Holding Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-900">Fleet Status</h3>
          <span className="text-[10px] font-semibold text-slate-500">
            {holdingBuses.length} holding
          </span>
        </div>
        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
          {buses.map((bus) => (
            <div
              key={bus.id}
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px]"
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex h-5 items-center rounded px-1.5 text-[10px] font-extrabold text-white"
                  style={{ backgroundColor: bus.color }}
                >
                  B{bus.id}
                </span>
                <span className="font-medium text-slate-700">
                  {bus.nearestStop.name}
                </span>
              </div>
              <span
                className={`text-[10px] font-bold ${
                  bus.isHolding ? "text-amber-700" : "text-slate-500"
                }`}
              >
                {bus.isHolding ? "HOLD" : `${bus.speedKph} km/h`}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* GTFS Validation Guard & Export */}
      <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900">
            GTFS Export Guard
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              gtfsCheck.valid
                ? "bg-emerald-100 text-emerald-800"
                : "bg-rose-100 text-rose-700"
            }`}
          >
            {gtfsCheck.valid ? "GTFS Verified ✓" : "Check Failed"}
          </span>
        </div>
        <div className="mb-2.5 grid grid-cols-3 gap-1 text-center text-[10px] text-slate-600">
          <div className="rounded bg-white p-1 border border-slate-200">
            <div className="font-extrabold text-slate-900">
              {gtfsCheck.counts.stops}
            </div>
            <div>Stops</div>
          </div>
          <div className="rounded bg-white p-1 border border-slate-200">
            <div className="font-extrabold text-slate-900">
              {gtfsCheck.counts.trips}
            </div>
            <div>Trips</div>
          </div>
          <div className="rounded bg-white p-1 border border-slate-200">
            <div className="font-extrabold text-slate-900">
              {gtfsCheck.counts.stopTimes}
            </div>
            <div>Stop Times</div>
          </div>
        </div>
        <button
          type="button"
          disabled={isExporting || !gtfsCheck.valid}
          onClick={onDownloadGtfs}
          className="w-full rounded-lg bg-slate-900 py-2 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-40"
        >
          {isExporting ? "Exporting ZIP..." : "Download GTFS (.zip)"}
        </button>
      </section>
    </div>
  );
}