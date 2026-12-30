import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MapView from "@/components/MapView";
import Sidebar from "@/components/Sidebar";
import TripPlannerPanel from "@/components/TripPlannerPanel";
import { downloadGtfsZip } from "@/lib/gtfs";
import { detectBunching, type BunchedPair } from "@/lib/headway";
import {
  TIME_SCALE,
  applyHold,
  createBuses,
  getCondition,
  setDemoBoost,
  snapshotAll,
  stepBuses,
  type BusRuntime,
  type BusSnapshot,
  type ConditionId,
} from "@/lib/simulation";
import type { TripPlan } from "@/lib/tripPlanner";

type ViewMode = "operator" | "commuter";

const OPERATOR_CREDENTIALS = {
  username: "operator",
  password: "operator",
};

const STOP_NAMES = [
  "Ratnapark",
  "Maitighar",
  "New Baneshwor",
  "Tinkune",
  "Koteshwor",
  "Jadibuti",
];

function speakHoldAlert(pair: BunchedPair) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(
    `Attention Bus ${pair.trailerId}. Please hold at ${pair.holdStopName} for 1 minute to restore spacing.`,
  );
  utterance.rate = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function estimateEtaMinutes(
  bus: BusSnapshot,
  stopIndex: number,
  speedFactor: number,
): number {
  const totalStops = STOP_NAMES.length - 1;
  const busStopIndex = STOP_NAMES.indexOf(bus.nearestStop.name);
  const currentIdx = busStopIndex >= 0 ? busStopIndex : 0;

  let stopsAway = 0;
  if (bus.direction === 1) {
    stopsAway =
      stopIndex >= currentIdx
        ? stopIndex - currentIdx
        : totalStops - currentIdx + (totalStops - stopIndex);
  } else {
    stopsAway =
      stopIndex <= currentIdx
        ? currentIdx - stopIndex
        : currentIdx + stopIndex;
  }

  const baseDistanceM =
    stopsAway === 0
      ? Math.max(80, bus.nearestStopDistanceM)
      : stopsAway * 950;

  const effectiveSpeedKph = Math.max(10, bus.speedKph || 30 * speedFactor);
  const etaMin = baseDistanceM / (effectiveSpeedKph / 3.6) / 60;
  return Math.max(1, Math.round(etaMin));
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>("commuter");
  const [operatorUnlocked, setOperatorUnlocked] = useState(false);
  const [showAuthForm, setShowAuthForm] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");

  const [selectedStop, setSelectedStop] = useState<string>("New Baneshwor");
  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);

  const [buses, setBuses] = useState<BusRuntime[]>(() => createBuses());
  const [snapshots, setSnapshots] = useState<BusSnapshot[]>(() =>
    snapshotAll(createBuses(), 1),
  );
  const [isRunning, setIsRunning] = useState(true);
  const [condition, setCondition] = useState<ConditionId>("normal");
  const [isExporting, setIsExporting] = useState(false);
  const [demoBoostActive, setDemoBoostActive] = useState(false);
  const busesRef = useRef(buses);
  const speedFactor = getCondition(condition).speedFactor;

  useEffect(() => {
    busesRef.current = buses;
    setSnapshots(snapshotAll(buses, speedFactor));
  }, [buses, speedFactor]);

  useEffect(() => {
    if (!isRunning) return;
    let frame: number;
    let last = performance.now();
    const tick = (now: number) => {
      const dtReal = Math.min((now - last) / 1000, 0.25);
      last = now;
      stepBuses(busesRef.current, dtReal * TIME_SCALE, speedFactor);
      setSnapshots(snapshotAll(busesRef.current, speedFactor));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isRunning, speedFactor]);

  const bunchedPairs = useMemo(
    () => detectBunching(snapshots),
    [snapshots],
  );

  const bunchedBusIds = useMemo(
    () => new Set(bunchedPairs.flatMap((p) => [p.leaderId, p.trailerId])),
    [bunchedPairs],
  );

  const emptySet = useMemo(() => new Set<number>(), []);

  const commuterArrivals = useMemo(() => {
    const stopIdx = STOP_NAMES.indexOf(selectedStop);
    return snapshots
      .map((bus) => ({
        bus,
        etaMin: estimateEtaMinutes(bus, stopIdx, speedFactor),
        destination: bus.direction === 1 ? "Toward Jadibuti" : "Toward Ratnapark",
      }))
      .sort((a, b) => a.etaMin - b.etaMin)
      .slice(0, 3);
  }, [snapshots, selectedStop, speedFactor]);

  const anySpacingInProgress = useMemo(
    () => snapshots.some((b) => b.isHolding),
    [snapshots],
  );

  const handlePlanChange = useCallback((plan: TripPlan | null) => {
    setActivePlan(plan);
  }, []);

  const handleSelectCommuterMode = useCallback(() => {
    setShowAuthForm(false);
    setAuthError("");
    setViewMode("commuter");
  }, []);

  const handleSelectOperatorMode = useCallback(() => {
    if (operatorUnlocked) {
      setShowAuthForm(false);
      setViewMode("operator");
      return;
    }
    setAuthError("");
    setShowAuthForm(true);
  }, [operatorUnlocked]);

  const handleAuthSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (
        usernameInput.trim() === OPERATOR_CREDENTIALS.username &&
        passwordInput === OPERATOR_CREDENTIALS.password
      ) {
        setOperatorUnlocked(true);
        setShowAuthForm(false);
        setViewMode("operator");
        setUsernameInput("");
        setPasswordInput("");
        setAuthError("");
      } else {
        setAuthError("Invalid username or password.");
      }
    },
    [usernameInput, passwordInput],
  );

  const handleLockOperator = useCallback(() => {
    setOperatorUnlocked(false);
    setShowAuthForm(false);
    setViewMode("commuter");
  }, []);

  const handleApplyHold = useCallback((busId: number) => {
    setBuses((prev) => applyHold(prev, busId));
  }, []);

  const handleVoiceAlert = useCallback((pair: BunchedPair) => {
    speakHoldAlert(pair);
  }, []);

  const handleReset = useCallback(() => {
    window.speechSynthesis?.cancel();
    setDemoBoostActive(false);
    setBuses(createBuses());
  }, []);

  const handleToggleDemoBoost = useCallback(() => {
    setDemoBoostActive((active) => {
      const next = !active;
      setBuses((prev) => setDemoBoost(prev, next));
      return next;
    });
  }, []);

  const handleDownloadGtfs = useCallback(async () => {
    setIsExporting(true);
    try {
      await downloadGtfsZip();
    } finally {
      setIsExporting(false);
    }
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-100">
      <div className="relative z-10 flex h-full w-80 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 p-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/80 p-1">
            <button
              type="button"
              onClick={handleSelectCommuterMode}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === "commuter" && !showAuthForm
                  ? "bg-white text-sky-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Commuter View
            </button>
            <button
              type="button"
              onClick={handleSelectOperatorMode}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === "operator" || showAuthForm
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {operatorUnlocked ? "Operator Control" : "Operator 🔒"}
            </button>
          </div>

          {showAuthForm && !operatorUnlocked && (
            <form
              onSubmit={handleAuthSubmit}
              className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <div className="text-xs font-bold text-slate-900">
                Operator Sign In
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Username
                </label>
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  autoFocus
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Password
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
                />
              </div>
              {authError && (
                <p className="text-[11px] font-medium text-rose-600">
                  {authError}
                </p>
              )}
              <div className="flex gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthForm(false);
                    setAuthError("");
                  }}
                  className="flex-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-md bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Unlock
                </button>
              </div>
            </form>
          )}

          {operatorUnlocked && viewMode === "operator" && (
            <button
              type="button"
              onClick={handleLockOperator}
              className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
            >
              Lock Operator View
            </button>
          )}
        </div>

        {viewMode === "operator" && operatorUnlocked ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Sidebar
              buses={snapshots}
              bunchedPairs={bunchedPairs}
              isRunning={isRunning}
              condition={condition}
              onConditionChange={setCondition}
              onDownloadGtfs={handleDownloadGtfs}
              isExporting={isExporting}
              demoBoostActive={demoBoostActive}
              onToggleDemoBoost={handleToggleDemoBoost}
              onToggleRun={() => setIsRunning((r) => !r)}
              onReset={handleReset}
              onApplyHold={handleApplyHold}
              onVoiceAlert={handleVoiceAlert}
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">GatiSutra Live</h1>
              <p className="text-xs text-slate-500">
                Multi-route transit · Ratnapark, Kalanki, Jadibuti & Lagankhel
              </p>
            </div>

            <TripPlannerPanel
              speedFactor={speedFactor}
              onPlanChange={handlePlanChange}
            />

            <div>
              <label
                htmlFor="stop-select"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Select Your Stop
              </label>
              <select
                id="stop-select"
                value={selectedStop}
                onChange={(e) => setSelectedStop(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm focus:border-sky-500 focus:outline-none"
              >
                {STOP_NAMES.map((stop) => (
                  <option key={stop} value={stop}>
                    {stop}
                  </option>
                ))}
              </select>
            </div>

            {anySpacingInProgress && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Spacing in progress — on-time arrival protected
              </div>
            )}

            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Next Arriving Buses
              </h2>
              {commuterArrivals.map(({ bus, etaMin, destination }) => (
                <div
                  key={bus.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: bus.color }}
                    >
                      {bus.id}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Bus {bus.id}
                      </div>
                      <div className="text-xs text-slate-500">{destination}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-bold text-sky-700">
                      {etaMin} min
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      ETA
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
              Condition:{" "}
              <span className="font-semibold text-slate-700">
                {getCondition(condition).label}
              </span>
              . Bus spacing is managed automatically by the control center.
            </div>
          </div>
        )}
      </div>

      <main className="relative z-0 h-full flex-1">
        <MapView
          buses={snapshots}
          bunchedBusIds={viewMode === "operator" ? bunchedBusIds : emptySet}
          activePlan={viewMode === "commuter" ? activePlan : null}
        />
      </main>
    </div>
  );
}