import { useMemo } from "react";
import type { BunchedPair } from "@/lib/headway";
import type { BusSnapshot } from "@/lib/simulation";

interface BusHealthHUDProps {
  buses: BusSnapshot[];
  bunchedPairs: BunchedPair[];
  showOperatorAlerts?: boolean;
  autoSpacing?: boolean;
  onToggleAutoSpacing?: () => void;
}

export default function BusHealthHUD({
  buses,
  bunchedPairs,
  showOperatorAlerts = false,
  autoSpacing = false,
  onToggleAutoSpacing,
}: BusHealthHUDProps) {
  const stats = useMemo(() => {
    const active = buses.length;
    const holding = buses.filter((b) => b.isHolding).length;
    const avgSpeed =
      active > 0
        ? Math.round(buses.reduce((sum, b) => sum + b.speedKph, 0) / active)
        : 0;

    const spacingScore = Math.max(25, 100 - bunchedPairs.length * 22);
    const estWaitMin =
      bunchedPairs.length === 0
        ? 4.5
        : +(4.5 + bunchedPairs.length * 2.1).toFixed(1);

    return { active, holding, avgSpeed, spacingScore, estWaitMin };
  }, [buses, bunchedPairs]);

  const isHealthy = bunchedPairs.length === 0;

  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-[1000] max-w-[calc(100vw-130px)] rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-xl backdrop-blur">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 pr-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-extrabold text-white">
            G
          </span>
          <div className="leading-tight">
            <div className="text-xs font-extrabold text-slate-900">
              GatiSutra Live
            </div>
            <div className="text-[10px] font-medium text-slate-500">
              {showOperatorAlerts
                ? "Kathmandu Headway Control"
                : "Commuter Corridor View"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-l border-slate-200 pl-3">
          <div className="leading-tight">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Fleet
            </div>
            <div className="text-xs font-extrabold text-slate-900">
              {stats.active} Active · {stats.avgSpeed} km/h
            </div>
          </div>

          <div className="border-l border-slate-200 pl-2 leading-tight">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Est. Wait
            </div>
            <div className="text-xs font-extrabold text-sky-700">
              ~{stats.estWaitMin} min
            </div>
          </div>

          {showOperatorAlerts ? (
            <>
              <div className="border-l border-slate-200 pl-2 leading-tight">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Spacing
                </div>
                <div
                  className={`text-xs font-extrabold ${
                    isHealthy ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {stats.spacingScore}%
                  {stats.holding > 0 ? ` (${stats.holding} holding)` : ""}
                </div>
              </div>

              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  isHealthy
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {isHealthy
                  ? "Spacing OK"
                  : `${bunchedPairs.length} Bunching Alert${bunchedPairs.length > 1 ? "s" : ""}`}
              </span>

              {onToggleAutoSpacing && (
                <button
                  type="button"
                  onClick={onToggleAutoSpacing}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    autoSpacing
                      ? "border-sky-600 bg-sky-600 text-white hover:bg-sky-700"
                      : "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {autoSpacing ? "Auto-Hold: ON" : "Auto-Hold: OFF"}
                </button>
              )}
            </>
          ) : (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              {stats.holding > 0 ? "Service Spacing Active" : "Live Tracking"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}