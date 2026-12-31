import { useEffect, useMemo, useRef, useState } from "react";
import { ALL_STOPS, haversineMeters, type LatLngTuple } from "@/lib/network";
import { planTrip, type TripPlan } from "@/lib/tripPlanner";

interface WhiteCaneHUDProps {
  speedFactor: number;
  onPlanChange: (plan: TripPlan | null) => void;
  onUserLocationChange: (
    coords: LatLngTuple | null,
    heading: number | null,
  ) => void;
  onFocusCoords: (coords: LatLngTuple | null) => void;
}

const ORIGIN_PRESETS: Array<{ label: string; coords: LatLngTuple }> = [
  { label: "Soalteemode", coords: [27.6968, 85.2974] },
  { label: "Kalanki", coords: [27.6939, 85.2816] },
  { label: "Ratnapark", coords: [27.705, 85.3142] },
  { label: "New Baneshwor", coords: [27.6915, 85.3422] },
];

export default function WhiteCaneHUD({
  speedFactor,
  onPlanChange,
  onUserLocationChange,
  onFocusCoords,
}: WhiteCaneHUDProps) {
  const [originKey, setOriginKey] = useState<string>(ORIGIN_PRESETS[0]!.label);
  const [destinationId, setDestinationId] = useState<string>("S12"); // NAC / New Road
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [highContrast, setHighContrast] = useState<boolean>(false);
  const [gpsActive, setGpsActive] = useState<boolean>(false);
  const [gpsCoords, setGpsCoords] = useState<LatLngTuple | null>(null);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);

  const announcedStepRef = useRef<string>("");

  const originPreset = useMemo(
    () =>
      ORIGIN_PRESETS.find((p) => p.label === originKey) ?? ORIGIN_PRESETS[0]!,
    [originKey],
  );

  const activeOriginCoords: LatLngTuple = gpsCoords ?? originPreset.coords;
  const activeOriginLabel = gpsCoords ? "GPS Location" : originPreset.label;

  const plan = useMemo(
    () =>
      planTrip(
        activeOriginCoords,
        activeOriginLabel,
        destinationId,
        speedFactor,
      ),
    [activeOriginCoords, activeOriginLabel, destinationId, speedFactor],
  );

  useEffect(() => {
    onPlanChange(plan);
    setStepIndex(0);
    announcedStepRef.current = "";
  }, [plan, onPlanChange]);

  useEffect(() => {
    onUserLocationChange(activeOriginCoords, headingDeg);
  }, [activeOriginCoords, headingDeg, onUserLocationChange]);

  // Optional live GPS + compass heading when user enables GPS
  useEffect(() => {
    if (!gpsActive || typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next: LatLngTuple = [pos.coords.latitude, pos.coords.longitude];
        setGpsCoords(next);
        onFocusCoords(next);
      },
      () => {
        setGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const webkitHeading = (
        event as DeviceOrientationEvent & { webkitCompassHeading?: number }
      ).webkitCompassHeading;
      if (typeof webkitHeading === "number" && !Number.isNaN(webkitHeading)) {
        setHeadingDeg(webkitHeading);
      } else if (typeof event.alpha === "number") {
        setHeadingDeg((360 - event.alpha) % 360);
      }
    };

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.removeEventListener("deviceorientation", handleOrientation);
    };
  }, [gpsActive, onFocusCoords]);

  const currentStep = plan?.steps[stepIndex] ?? null;

  const speakCurrentStep = (force = false) => {
    if (!plan || !currentStep) return;
    const key = `${destinationId}-${stepIndex}`;
    if (!force && announcedStepRef.current === key) return;
    announcedStepRef.current = key;

    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const text =
      currentStep.type === "walk"
        ? `Step ${stepIndex + 1}: Walk ${currentStep.distanceMeters} meters from ${currentStep.fromLabel} to ${currentStep.toStop.name}, about ${currentStep.minutes} minutes.`
        : `Step ${stepIndex + 1}: Board ${currentStep.route.shortName} at ${currentStep.fromStop.name} toward ${currentStep.toStop.name}, ${currentStep.stopsCount} stops, about ${currentStep.minutes} minutes.`;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  // Proximity cue check (120m approaching / 30m arrived)
  useEffect(() => {
    if (!currentStep) return;
    const targetCoords: LatLngTuple =
      currentStep.type === "walk"
        ? [currentStep.toStop.lat, currentStep.toStop.lng]
        : [currentStep.toStop.lat, currentStep.toStop.lng];
    const dist = Math.round(haversineMeters(activeOriginCoords, targetCoords));
    if (dist <= 30 || dist <= 120) {
      speakCurrentStep(false);
    }
  });

  const surfaceClass = highContrast
    ? "border-amber-400 bg-black text-amber-200"
    : "border-slate-200 bg-white/95 text-[#0F172A]";

  return (
    <aside
      className={`pointer-events-auto fixed right-3 top-14 z-[1120] w-80 max-w-[calc(100vw-24px)] rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${surfaceClass}`}
      aria-label="Commuter trip and accessibility guide"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-extrabold">Trip & Voice Guide</div>
          <div className="text-[10px] opacity-75">
            Simulated route planner · Web Speech cues
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (gpsActive) {
                setGpsCoords(null);
                setGpsActive(false);
              } else {
                setGpsActive(true);
              }
            }}
            className={`rounded-md border px-2 py-1 text-[10px] font-bold ${
              gpsActive
                ? "border-[#10B981] bg-[#10B981] text-slate-950"
                : "border-slate-300 bg-slate-100 text-slate-800"
            }`}
          >
            {gpsActive ? "GPS On" : "GPS"}
          </button>
          <button
            type="button"
            onClick={() => setHighContrast((hc) => !hc)}
            className={`rounded-md border px-2 py-1 text-[10px] font-bold ${
              highContrast
                ? "border-amber-300 bg-amber-400 text-black"
                : "border-slate-300 bg-slate-100 text-slate-800"
            }`}
          >
            HC
          </button>
        </div>
      </div>

      <div className="mb-2.5 grid grid-cols-2 gap-1.5">
        <div>
          <label className="mb-0.5 block text-[10px] font-bold uppercase opacity-70">
            Start
          </label>
          <select
            value={gpsCoords ? "GPS" : originKey}
            onChange={(e) => {
              setGpsCoords(null);
              setGpsActive(false);
              setOriginKey(e.target.value);
              const found = ORIGIN_PRESETS.find((p) => p.label === e.target.value);
              if (found) onFocusCoords(found.coords);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-900"
          >
            {gpsCoords && <option value="GPS">GPS Location</option>}
            {ORIGIN_PRESETS.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-bold uppercase opacity-70">
            Destination
          </label>
          <select
            value={destinationId}
            onChange={(e) => setDestinationId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-900"
          >
            {ALL_STOPS.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {plan && currentStep && (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg bg-slate-900/5 px-2.5 py-1.5 text-[11px] font-bold">
            <span>
              Step {stepIndex + 1} of {plan.steps.length}
            </span>
            <span>~{plan.totalMinutes} min total</span>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-2.5 text-slate-900">
            {currentStep.type === "walk" ? (
              <div className="text-xs font-semibold">
                Walk {currentStep.distanceMeters} m from{" "}
                <span className="font-extrabold">{currentStep.fromLabel}</span> to{" "}
                <span className="font-extrabold">{currentStep.toStop.name}</span>{" "}
                (~{currentStep.minutes} min).
              </div>
            ) : (
              <div className="text-xs font-semibold">
                Take{" "}
                <span
                  className="inline-flex rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                  style={{ backgroundColor: currentStep.route.color }}
                >
                  {currentStep.route.shortName}
                </span>{" "}
                from{" "}
                <span className="font-extrabold">{currentStep.fromStop.name}</span>{" "}
                to{" "}
                <span className="font-extrabold">{currentStep.toStop.name}</span>{" "}
                ({currentStep.stopsCount} stops, ~{currentStep.minutes} min).
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={stepIndex <= 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => speakCurrentStep(true)}
              className="flex-1 rounded-lg bg-[#0F172A] py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
            >
              Speak Cue
            </button>
            <button
              type="button"
              disabled={stepIndex >= plan.steps.length - 1}
              onClick={() =>
                setStepIndex((i) => Math.min(plan.steps.length - 1, i + 1))
              }
              className="rounded-lg bg-[#10B981] px-2.5 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}