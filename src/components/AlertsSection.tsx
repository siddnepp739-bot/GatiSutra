import { BellRing, Hand, Volume2 } from "lucide-react";
import type { BunchedPair } from "@/lib/headway";

interface AlertsSectionProps {
  pairs: BunchedPair[];
  onApplyHold: (busId: number) => void;
  onVoiceAlert: (pair: BunchedPair) => void;
}

export default function AlertsSection({
  pairs,
  onApplyHold,
  onVoiceAlert,
}: AlertsSectionProps) {
  return (
    <section className="border-b border-slate-200 px-5 py-4">
      <div className="mb-2 flex items-center gap-2">
        <BellRing className="h-4 w-4 text-slate-500" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Active Alerts
        </h2>
      </div>

      {pairs.length === 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
          <p className="text-xs font-medium text-emerald-700">
            All buses evenly spaced
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {pairs.map((pair) => (
            <li
              key={`${pair.trailerId}-bunching`}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-red-700">
                  Bus {pair.leaderId} &amp; Bus {pair.trailerId} bunched
                </p>
                <span className="shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  Bunched
                </span>
              </div>
              <p className="mt-1 text-xs text-red-700/90">
                Gap: {pair.headwayMin.toFixed(1)} min ·{" "}
                {Math.round(pair.gapMeters)} m
              </p>
              {pair.trailerHolding ? (
                <p className="mt-1.5 text-xs font-medium text-amber-600">
                  Bus {pair.trailerId} holding at {pair.holdStopName} ·{" "}
                  {Math.ceil(pair.trailerHoldRemaining)}s left
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-600">
                  Recommended: Hold Bus {pair.trailerId} at{" "}
                  {pair.holdStopName} for 60s
                </p>
              )}
              {!pair.trailerHolding && (
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => onApplyHold(pair.trailerId)}
                    className="flex items-center gap-1.5 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                  >
                    <Hand className="h-3.5 w-3.5" /> Apply Hold
                  </button>
                  <button
                    onClick={() => onVoiceAlert(pair)}
                    className="flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Voice Alert
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
