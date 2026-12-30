import { useEffect, useMemo, useState } from "react";
import {
  ALL_STOPS,
  STOPS_BY_ID,
  findNearestStop,
  type LatLngTuple,
} from "@/lib/network";
import { planTrip, type TripPlan } from "@/lib/tripPlanner";

interface PresetPlace {
  id: string;
  label: string;
  coords: LatLngTuple;
}

const PRESET_ORIGINS: PresetPlace[] = [
  { id: "soalteemode", label: "Inside Soalteemode", coords: [27.6945, 85.2868] },
  { id: "baneshwor_in", label: "New Baneshwor Side St.", coords: [27.6898, 85.3372] },
  { id: "kupondole_in", label: "Kupondole Backroad", coords: [27.6861, 85.3189] },
];

const PRESET_DESTS: { id: string; label: string; stopId: string }[] = [
  { id: "nac", label: "NAC / New Road (Ratnapark)", stopId: "S01" },
  { id: "pulchowk", label: "Pulchowk Campus", stopId: "S13" },
  { id: "baneshwor", label: "New Baneshwor", stopId: "S03" },
  { id: "kalanki", label: "Kalanki Chowk", stopId: "S10" },
  { id: "lagankhel", label: "Lagankhel", stopId: "S14" },
];

function speakAndVibrate(text: string, vibratePattern: number[] = [80, 40, 80]) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(vibratePattern);
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.96;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

interface WhiteCaneHUDProps {
  speedFactor: number;
  onPlanChange: (plan: TripPlan | null) => void;
  onUserLocationChange: (coords: LatLngTuple | null, heading: number | null) => void;
  onFocusCoords: (coords: LatLngTuple | null) => void;
}

export default function WhiteCaneHUD({
  speedFactor,
  onPlanChange,
  onUserLocationChange,
  onFocusCoords,
}: WhiteCaneHUDProps) {
  const [originMode, setOriginMode] = useState<"preset" | "gps">("preset");
  const [originPresetId, setOriginPresetId] = useState<string>("soalteemode");
  const [destStopId, setDestStopId] = useState<string>("S01"); // NAC / Ratnapark
  const [liveGps, setLiveGps] = useState<LatLngTuple | null>(null);
  const [liveHeading, setLiveHeading] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>("");
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);

  const originCoords: LatLngTuple = useMemo(() => {
    if (originMode === "gps" && liveGps) return liveGps;
    const preset =
      PRESET_ORIGINS.find((p) => p.id === originPresetId) ?? PRESET_ORIGINS[0];
    return preset.coords;
  }, [originMode, liveGps, originPresetId]);

  const destCoords: LatLngTuple = useMemo(() => {
    const stop = STOPS_BY_ID[destStopId] ?? ALL_STOPS[0];
    return [stop.lat, stop.lng];
  }, [destStopId]);

  const plan = useMemo(
    () => planTrip(originCoords, destCoords, speedFactor),
    [originCoords, destCoords, speedFactor],
  );

  const nearestToOrigin = useMemo(
    () => findNearestStop(originCoords),
    [originCoords],
  );

  useEffect(() => {
    onPlanChange(plan);
    setActiveStepIdx(0);
  }, [plan, onPlanChange]);

  useEffect(() => {
    onUserLocationChange(originCoords, liveHeading);
    onFocusCoords(originCoords);
  }, [originCoords, liveHeading, onUserLocationChange, onFocusCoords]);

  const handleStartGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("GPS not supported here — using Soalteemode demo.");
      return;
    }
    setGpsStatus("Locating...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: LatLngTuple = [pos.coords.latitude, pos.coords.longitude];
        setLiveGps(coords);
        setLiveHeading(
          typeof pos.coords.heading === "number" && !Number.isNaN(pos.coords.heading)
            ? pos.coords.heading
            : null,
        );
        setOriginMode("gps");
        setGpsStatus("Live GPS active");
      },
      () => {
        setGpsStatus("Location blocked — using demo start.");
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const currentStep = plan?.steps[activeStepIdx] ?? null;

  const currentCueText = useMemo(() => {
    if (!currentStep) return "Select a destination to start guidance.";
    if (currentStep.type === "walk") {
      return `Walk ${currentStep.distanceMeters} meters, about ${currentStep.minutes} minutes, from ${currentStep.fromLabel} to ${currentStep.toLabel}.`;
    }
    return `Take bus ${currentStep.route.shortName} toward ${currentStep.headsign} from ${currentStep.fromStop.name}. Ride ${currentStep.stopsCount} stops to ${currentStep.toStop.name}, about ${currentStep.minutes} minutes.`;
  }, [currentStep]);

  return (
    <>
      {/* Top Floating "Where to?" Bar */}
      <div className="pointer-events-auto absolute left-3 right-3 top-3 z-[1000] mx-auto max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-xl backdrop-blur">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
              G
            </span>
            <div>
              <div className="text-xs font-extrabold tracking-tight text-slate-900">
                GatiSutra Guide
              </div>
              <div className="text-[10px] font-medium text-slate-500">
                Nearest stop: {nearestToOrigin.stop.name} ({nearestToOrigin.walkMinutes} min walk)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={
              originMode === "gps" ? () => setOriginMode("preset") : handleStartGps
            }
            className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
          >
            {originMode === "gps" ? "Use Demo" : "📍 My GPS"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Start From
            </label>
            {originMode === "gps" ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800">
                Live Location
              </div>
            ) : (
              <select
                value={originPresetId}
                onChange={(e) => setOriginPresetId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
              >
                {PRESET_ORIGINS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Where to?
            </label>
            <select
              value={destStopId}
              onChange={(e) => setDestStopId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
            >
              {PRESET_DESTS.map((d) => (
                <option key={d.id} value={d.stopId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {gpsStatus && (
          <p className="mt-1.5 text-[10px] font-medium text-slate-500">
            {gpsStatus}
          </p>
        )}
      </div>

      {/* Bottom Floating Live Guidance Sheet */}
      {plan && currentStep && (
        <div className="pointer-events-auto absolute bottom-3 left-3 right-3 z-[1000] mx-auto max-w-md rounded-2xl border border-slate-200 bg-slate-950/95 p-4 text-white shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-sky-300">
              Step {activeStepIdx + 1} of {plan.steps.length} · ~{plan.totalMinutes} min total
            </span>
            <span className="text-[11px] font-semibold text-slate-300">
              {plan.transfers === 0 ? "Direct" : `${plan.transfers} transfer`}
            </span>
          </div>

          <div className="mb-3 flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xl">
              {currentStep.type === "walk" ? "🚶" : "🚌"}
            </div>
            <div className="min-w-0 flex-1">
              {currentStep.type === "walk" ? (
                <>
                  <div className="text-base font-extrabold leading-snug">
                    Walk to {currentStep.toLabel}
                  </div>
                  <div className="text-xs text-slate-300">
                    {currentStep.distanceMeters} m · ~{currentStep.minutes} min
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-base font-extrabold leading-snug">
                    <span
                      className="rounded-md px-2 py-0.5 text-xs font-bold text-white"
                      style={{ backgroundColor: currentStep.route.color }}
                    >
                      {currentStep.route.shortName}
                    </span>
                    <span>Toward {currentStep.headsign}</span>
                  </div>
                  <div className="text-xs text-slate-300">
                    {currentStep.fromStop.name} → {currentStep.toStop.name} ({currentStep.stopsCount} stops · ~{currentStep.minutes} min)
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
              className="rounded-xl bg-white/10 py-2 text-xs font-bold text-white disabled:opacity-35 hover:bg-white/20"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={() => speakAndVibrate(currentCueText)}
              className="rounded-xl bg-sky-500 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
            >
              🔊 Speak Cue
            </button>
            <button
              type="button"
              disabled={activeStepIdx >= plan.steps.length - 1}
              onClick={() => {
                const nextIdx = Math.min(plan.steps.length - 1, activeStepIdx + 1);
                setActiveStepIdx(nextIdx);
                const nextStep = plan.steps[nextIdx];
                if (nextStep?.type === "bus") {
                  speakAndVibrate(
                    `Board ${nextStep.route.shortName} toward ${nextStep.headsign} at ${nextStep.fromStop.name}.`,
                    [120, 60, 120],
                  );
                } else if (nextStep?.type === "walk") {
                  speakAndVibrate(
                    `Walk ${nextStep.distanceMeters} meters to ${nextStep.toLabel}.`,
                    [80],
                  );
                }
              }}
              className="rounded-xl bg-white py-2 text-xs font-extrabold text-slate-950 disabled:opacity-35 hover:bg-slate-200"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </>
  );
}