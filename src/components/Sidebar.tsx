import {
  CloudRain,
  Download,
  Pause,
  Play,
  RotateCcw,
  Radio,
  Zap,
} from "lucide-react";
import AlertsSection from "@/components/AlertsSection";
import type { BunchedPair } from "@/lib/headway";
import { CONDITIONS, type ConditionId, type BusSnapshot } from "@/lib/simulation";

interface SidebarProps {
  buses: BusSnapshot[];
  bunchedPairs: BunchedPair[];
  isRunning: boolean;
  condition: ConditionId;
  onConditionChange: (id: ConditionId) => void;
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
  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-r border-slate-200 bg-white">
      <header className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <Radio className="h-5 w-5 text-blue-600" />
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            GatiSutra Control
          </h1>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Kathmandu headway control · Ratnapark ↔ Jadibuti
        </p>
      </header>

      <div className="flex gap-2 border-b border-slate-200 px-5 py-4">
        <button
          onClick={onToggleRun}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-white transition-colors ${
            isRunning
              ? "bg-amber-500 hover:bg-amber-600"
              : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          {isRunning ? (
            <>
              <Pause className="h-4 w-4" /> Pause
            </>
          ) : (
            <>
              <Play className="h-4 w-4" /> Play
            </>
          )}
        </button>
        <button
          onClick={onReset}
          className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
        >
          <RotateCcw className="h-4 w-4" /> Reset
        </button>
      </div>

      <div className="border-b border-slate-200 px-5 py-3">
        <button
          onClick={onToggleDemoBoost}
          className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
            demoBoostActive
              ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
              : "border-slate-300 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Zap className="h-4 w-4" />
          {demoBoostActive ? "Stop Demo Boost" : "Trigger Demo Bunch"}
        </button>
      </div>

      <section className="border-b border-slate-200 px-5 py-4">
        <div className="mb-2 flex items-center gap-2">
          <CloudRain className="h-4 w-4 text-slate-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Traffic / Weather
          </h2>
        </div>
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          {CONDITIONS.map((c) => (
            <button
              key={c.id}
              onClick={() => onConditionChange(c.id)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                condition === c.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </section>

      <AlertsSection
        pairs={bunchedPairs}
        onApplyHold={onApplyHold}
        onVoiceAlert={onVoiceAlert}
      />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Fleet · {buses.length} buses
        </h2>
        <ul className="space-y-2">
          {buses.map((bus) => (
            <li
              key={bus.id}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 transition-shadow hover:shadow-sm"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: bus.color }}
                >
                  {bus.id}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {bus.nearestStop.name}
                    </p>
                    {bus.isHolding ? (
                      <span className="shrink-0 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Holding
                      </span>
                    ) : (
                      <p className="shrink-0 text-xs font-semibold text-slate-700 tabular-nums">
                        {Math.round(bus.speedKph)} km/h
                      </p>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {bus.direction === 1 ? "Toward Jadibuti" : "Toward Ratnapark"}
                    {" · "}
                    {Math.round(bus.nearestStopDistanceM)} m from stop
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <footer className="border-t border-slate-200 px-5 py-4">
        <button
          onClick={onDownloadGtfs}
          disabled={isExporting}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {isExporting ? "Preparing…" : "Download GTFS .zip"}
        </button>
      </footer>
    </aside>
  );
}
