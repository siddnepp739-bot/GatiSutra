import { useMemo } from "react";
import type { BunchedPair } from "@/lib/headway";
import type { BusSnapshot } from "@/lib/simulation";

interface BusHealthHUDProps {
  buses: BusSnapshot[];
  bunchedPairs: BunchedPair[];
  showOperatorAlerts?: boolean;
}

export default function BusHealthHUD({
  buses,
  bunchedPairs,
  showOperatorAlerts = false,
}: BusHealthHUDProps) {
  const stats = useMemo(() => {
    const active = buses.length;
    const holding = buses.filter((b) => b.isHolding).length;
    const avgSpeed =
      active > 0
        ? Math.round(buses.reduce((sum, b) => sum + b.speedKph, 0) / active)
        : 0;

    const minGapM =
      bunchedPairs.length > 0
        ? Math.min(...bunchedPairs.map((p) => p.gapMeters))
        : null;

    return { active, holding, avgSpeed, minGapM };
  }, [buses, bunchedPairs]);

  const isHealthy = bunchedPairs.length === 0;

  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-[1000] max-w-[calc(100vw-130px)] rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-xl backdrop-blur">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 pr-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F172A] text-xs font-extrabold text-[#10B981]">
            GS
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <span>GatiSutra</span>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                SIMULATED
              </span>
            </div>
            <div className="text-[10px] font-medium text-slate-500">
              {showOperatorAlerts
                ? "Operator Headway Monitor (Manual Approval)"
                : "Kathmandu Commuter View"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-l border-slate-200 pl-3">
          <div className="leading-tight">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Fleet
            </div>
            <div className="text-xs font-extrabold text-slate-900">
              {stats.active} · {stats.avgSpeed} km/h
            </div>
          </div>

          {showOperatorAlerts ? (
            <>
              <div className="border-l border-slate-200 pl-2 leading-tight">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Min Gap
                </div>
                <div className="text-xs font-extrabold text-slate-900">
                  {stats.minGapM !== null ? `${stats.minGapM} m` : "Nominal"}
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
                  ? "Spacing Nominal"
                  : `${bunchedPairs.length} Bunching Candidate${bunchedPairs.length > 1 ? "s" : ""}`}
              </span>
            </>
          ) : (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              {stats.holding > 0 ? `${stats.holding} Bus Holding` : "Simulated Feed"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}