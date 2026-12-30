import { useMemo, useState } from "react";
import {
  ALL_STOPS,
  STOPS_BY_ID,
  type LatLngTuple,
} from "@/lib/network";
import { planTrip, type TripPlan } from "@/lib/tripPlanner";

interface TripPlannerPanelProps {
  speedFactor: number;
  onPlanChange?: (plan: TripPlan | null, origin: LatLngTuple, destination: LatLngTuple) => void;
}

export default function TripPlannerPanel({
  speedFactor,
  onPlanChange,
}: TripPlannerPanelProps) {
  const [originId, setOriginId] = useState<string>("S03"); // New Baneshwor
  const [destId, setDestId] = useState<string>("S13"); // Pulchowk (requires transfer at Maitighar)
  const [useGps, setUseGps] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<LatLngTuple | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>("");

  const originCoords: LatLngTuple = useMemo(() => {
    if (useGps && gpsCoords) return gpsCoords;
    const stop = STOPS_BY_ID[originId] ?? ALL_STOPS[0];
    return [stop.lat, stop.lng];
  }, [useGps, gpsCoords, originId]);

  const destCoords: LatLngTuple = useMemo(() => {
    const stop = STOPS_BY_ID[destId] ?? ALL_STOPS[ALL_STOPS.length - 1];
    return [stop.lat, stop.lng];
  }, [destId]);

  const plan = useMemo(() => {
    const computed = planTrip(originCoords, destCoords, speedFactor);
    onPlanChange?.(computed, originCoords, destCoords);
    return computed;
  }, [originCoords, destCoords, speedFactor, onPlanChange]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus("GPS unavailable on this browser.");
      return;
    }
    setGpsStatus("Locating...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: LatLngTuple = [pos.coords.latitude, pos.coords.longitude];
        setGpsCoords(coords);
        setUseGps(true);
        setGpsStatus("Using live GPS");
      },
      () => {
        setGpsStatus("Permission denied — pick a stop.");
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Door-to-Door Trip Planner
        </h2>
        <button
          type="button"
          onClick={useGps ? () => setUseGps(false) : handleUseMyLocation}
          className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
        >
          {useGps ? "Use Stop" : "Use GPS"}
        </button>
      </div>

      {gpsStatus && (
        <p className="text-[11px] text-slate-500">{gpsStatus}</p>
      )}

      {!useGps && (
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            Start Near
          </label>
          <select
            value={originId}
            onChange={(e) => setOriginId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            {ALL_STOPS.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          Destination
        </label>
        <select
          value={destId}
          onChange={(e) => setDestId(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
        >
          {ALL_STOPS.map((stop) => (
            <option key={stop.id} value={stop.id}>
              {stop.name}
            </option>
          ))}
        </select>
      </div>

      {plan ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
            <span className="text-xs font-bold text-slate-900">
              ~{plan.totalMinutes} min total
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {plan.transfers === 0
                ? "Direct"
                : `${plan.transfers} transfer`}
            </span>
          </div>

          <ol className="space-y-2 text-xs">
            {plan.steps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px]">
                  {step.type === "walk" ? "🚶" : "🚌"}
                </span>
                <div className="min-w-0 flex-1">
                  {step.type === "walk" ? (
                    <>
                      <div className="font-medium text-slate-800">
                        Walk {step.fromLabel} → {step.toLabel}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {step.distanceMeters} m · ~{step.minutes} min
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: step.route.color }}
                        />
                        {step.route.shortName} toward {step.headsign}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {step.fromStop.name} → {step.toStop.name} ({step.stopsCount} stops · ~{step.minutes} min)
                      </div>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          No 1-transfer route found yet for this pair.
        </div>
      )}
    </div>
  );
}