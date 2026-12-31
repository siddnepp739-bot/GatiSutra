import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BusHealthHUD from "@/components/BusHealthHUD";
import MapView from "@/components/MapView";
import Sidebar from "@/components/Sidebar";
import StopArrivalsDrawer from "@/components/StopArrivalsDrawer";
import WhiteCaneHUD from "@/components/WhiteCaneHUD";
import { downloadGtfsZip } from "@/lib/gtfs";
import { detectBunching, type BunchedPair } from "@/lib/headway";
import type { LatLngTuple } from "@/lib/network";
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

// Prototype demo gate only — replace with server-side auth before production
const OPERATOR_CREDENTIALS = {
  username: "operator",
  password: "operator",
};

function speakHoldAdvisory(pair: BunchedPair) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(
    `Advisory for Bus ${pair.trailerId} on route ${pair.routeId}. Suggested hold at ${pair.holdStopName}. Gap ${pair.gapMeters} meters.`,
  );
  utterance.rate = 0.98;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>("commuter");
  const [operatorUnlocked, setOperatorUnlocked] = useState(false);
  const [showAuthForm, setShowAuthForm] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");

  const [showUserGuide, setShowUserGuide] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string>("S10");
  const [arrivalsOpen, setArrivalsOpen] = useState(false);

  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);
  const [userLocation, setUserLocation] = useState<LatLngTuple | null>(null);
  const [userHeading, setUserHeading] = useState<number | null>(null);
  const [focusCoords, setFocusCoords] = useState<LatLngTuple | null>(null);

  const [buses, setBuses] = useState<BusRuntime[]>(() => createBuses());
  const [snapshots, setSnapshots] = useState<BusSnapshot[]>(() =>
    snapshotAll(createBuses(), getCondition("normal").speedFactor),
  );
  const [isRunning, setIsRunning] = useState(true);
  const [condition, setCondition] = useState<ConditionId>("normal");
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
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

  const bunchedPairs = useMemo(() => detectBunching(snapshots), [snapshots]);
  const bunchedBusIds = useMemo(
    () => new Set(bunchedPairs.flatMap((p) => [p.leaderId, p.trailerId])),
    [bunchedPairs],
  );
  const emptyBusSet = useMemo(() => new Set<number>(), []);
  const isOperatorActive = viewMode === "operator" && operatorUnlocked;

  const handleStopSelect = useCallback((stopId: string) => {
    setSelectedStopId(stopId);
    setArrivalsOpen(true);
  }, []);

  const handleSelectOperatorMode = useCallback(() => {
    if (operatorUnlocked) {
      setShowAuthForm(false);
      setViewMode("operator");
      return;
    }
    setAuthError("");
    setShowAuthForm((s) => !s);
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
        setAuthError("Invalid prototype credentials.");
      }
    },
    [usernameInput, passwordInput],
  );

  const handleLockOperator = useCallback(() => {
    setOperatorUnlocked(false);
    setShowAuthForm(false);
    setViewMode("commuter");
  }, []);

  // Explicitly operator-approved hold intervention
  const handleApplyHold = useCallback((busId: number) => {
    setBuses((prev) => applyHold(prev, busId));
  }, []);

  const handleVoiceAlert = useCallback((pair: BunchedPair) => {
    speakHoldAdvisory(pair);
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
    setExportStatus(null);
    try {
      const result = await downloadGtfsZip();
      setExportStatus(
        result.valid
          ? `Exported ${result.counts.trips} trips (${result.counts.stopTimes} stop times).`
          : "Validation failed.",
      );
    } catch (err) {
      setExportStatus(
        err instanceof Error ? err.message : "GTFS export failed.",
      );
    } finally {
      setIsExporting(false);
    }
  }, []);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-slate-100">
      {isOperatorActive && (
        <div className="relative z-20 flex h-full w-80 shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-3 py-2.5 text-white">
            <span className="text-xs font-bold">Operator Control</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode("commuter")}
                className="rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
              >
                Commuter
              </button>
              <button
                type="button"
                onClick={handleLockOperator}
                className="rounded-md bg-[#10B981] px-2 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Lock
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {exportStatus && (
              <div className="mx-3 mt-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                {exportStatus}
              </div>
            )}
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
        </div>
      )}

      <main className="relative h-full flex-1">
        <MapView
          buses={snapshots}
          bunchedBusIds={isOperatorActive ? bunchedBusIds : emptyBusSet}
          activePlan={viewMode === "commuter" && showUserGuide ? activePlan : null}
          userLocation={viewMode === "commuter" && showUserGuide ? userLocation : null}
          userHeadingDeg={viewMode === "commuter" && showUserGuide ? userHeading : null}
          focusCoords={viewMode === "commuter" && showUserGuide ? focusCoords : null}
          onStopSelect={handleStopSelect}
        />

        {viewMode === "commuter" && (
          <>
            {!showUserGuide && (
              <BusHealthHUD
                buses={snapshots}
                bunchedPairs={bunchedPairs}
                showOperatorAlerts={false}
              />
            )}

            {showUserGuide && (
              <WhiteCaneHUD
                speedFactor={speedFactor}
                onPlanChange={setActivePlan}
                onUserLocationChange={(coords, heading) => {
                  setUserLocation(coords);
                  setUserHeading(heading);
                }}
                onFocusCoords={setFocusCoords}
              />
            )}

            <div className="pointer-events-none fixed bottom-3 left-3 z-[1150] flex flex-col items-start gap-2">
              <div className="pointer-events-auto">
                <StopArrivalsDrawer
                  buses={snapshots}
                  referenceCoords={userLocation}
                  speedFactor={speedFactor}
                  selectedStopId={selectedStopId}
                  onSelectStopId={setSelectedStopId}
                  isOpen={arrivalsOpen}
                  onOpenChange={setArrivalsOpen}
                />
              </div>

              <button
                type="button"
                onClick={() => setShowUserGuide((prev) => !prev)}
                className={`pointer-events-auto flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-extrabold shadow-xl backdrop-blur transition ${
                  showUserGuide
                    ? "border-amber-400 bg-amber-400 text-slate-950"
                    : "border-slate-700/80 bg-[#0F172A]/95 text-white hover:bg-slate-900"
                }`}
                aria-pressed={showUserGuide}
              >
                <span>{showUserGuide ? "Close Guide" : "Trip Guide"}</span>
              </button>
            </div>

            <div className="absolute right-3 top-3 z-[1100]">
              <button
                type="button"
                onClick={handleSelectOperatorMode}
                className="rounded-full border border-slate-300 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-md hover:bg-slate-100"
              >
                {operatorUnlocked ? "Operator" : "Operator Lock"}
              </button>

              {showAuthForm && !operatorUnlocked && (
                <form
                  onSubmit={handleAuthSubmit}
                  className="mt-2 w-60 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
                >
                  <div className="text-xs font-bold text-slate-900">
                    Operator Sign In (Demo)
                  </div>
                  <input
                    type="text"
                    placeholder="Username"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    autoFocus
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#10B981] focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#10B981] focus:outline-none"
                  />
                  {authError && (
                    <p className="text-[11px] font-medium text-rose-600">
                      {authError}
                    </p>
                  )}
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAuthForm(false)}
                      className="flex-1 rounded-md border border-slate-200 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="flex-1 rounded-md bg-[#0F172A] py-1.5 text-xs font-semibold text-white"
                    >
                      Unlock
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}

        {isOperatorActive && (
          <BusHealthHUD
            buses={snapshots}
            bunchedPairs={bunchedPairs}
            showOperatorAlerts
          />
        )}
      </main>
    </div>
  );
}