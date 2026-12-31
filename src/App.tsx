import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MapView from "@/components/MapView";
import Sidebar from "@/components/Sidebar";
import StopArrivalsDrawer from "@/components/StopArrivalsDrawer";
import WhiteCaneHUD from "@/components/WhiteCaneHUD";
import { downloadGtfsZip } from "@/lib/gtfs";
import { detectBunching, type BunchedPair } from "@/lib/headway";
import {
  ALL_STOPS,
  NETWORK_ROUTES,
  loadRoadPolyline,
  type LatLngTuple,
} from "@/lib/network";
import {
  TIME_SCALE,
  applyHold,
  computeStopArrivals,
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

const PINNED_STOPS_KEY = "gatisutra_pinned_stops_v1";

function loadPinnedStops(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PINNED_STOPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const busRuntimeRef = useRef<BusRuntime[]>(createBuses());
  const [roadLines, setRoadLines] = useState<Record<string, LatLngTuple[]>>({});
  const roadLinesRef = useRef<Record<string, LatLngTuple[]>>({});
  roadLinesRef.current = roadLines;

  const [condition, setCondition] = useState<ConditionId>("normal");
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [demoBoostActive, setDemoBoostActive] = useState<boolean>(false);
  const [tick, setTick] = useState<number>(0);

  useEffect(() => {
    let active = true;
    void Promise.all(
      NETWORK_ROUTES.map(
        async (route) => [route.id, await loadRoadPolyline(route)] as const,
      ),
    ).then((entries) => {
      if (!active) return;
      const next = Object.fromEntries(entries);
      setRoadLines(next);
      busRuntimeRef.current = busRuntimeRef.current.map((bus) => ({
        ...bus,
        coordIndex: 0,
        progress: 0,
      }));
      setTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  const conditionConfig = useMemo(() => getCondition(condition), [condition]);

  const buses: BusSnapshot[] = useMemo(() => {
    void tick;
    return snapshotAll(
      busRuntimeRef.current,
      conditionConfig.speedFactor,
      roadLines,
    );
  }, [tick, conditionConfig.speedFactor, roadLines]);

  const bunchedPairs: BunchedPair[] = useMemo(
    () => detectBunching(buses),
    [buses],
  );

  const bunchedBusIds = useMemo(() => {
    const set = new Set<number>();
    for (const pair of bunchedPairs) {
      set.add(pair.leaderId);
      set.add(pair.trailerId);
    }
    return set;
  }, [bunchedPairs]);

  const [arrivalsOpen, setArrivalsOpen] = useState<boolean>(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [destinationStopId, setDestinationStopId] = useState<string | null>(
    null,
  );
  const [pinnedStopIds, setPinnedStopIds] = useState<string[]>(loadPinnedStops);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);
  const [userLocation, setUserLocation] = useState<LatLngTuple | null>(null);
  const [userHeadingDeg, setUserHeadingDeg] = useState<number | null>(null);
  const [focusCoords, setFocusCoords] = useState<LatLngTuple | null>(null);

  const [operatorOpen, setOperatorOpen] = useState<boolean>(false);
  const [operatorAuthed, setOperatorAuthed] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<string>("");
  const [authPass, setAuthPass] = useState<string>("");
  const [authError, setAuthError] = useState<string>("");
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PINNED_STOPS_KEY, JSON.stringify(pinnedStopIds));
    } catch {
      // Ignore storage errors
    }
  }, [pinnedStopIds]);

  useEffect(() => {
    if (!isRunning) return;
    let lastTs = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const dtRealSec = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      stepBuses(
        busRuntimeRef.current,
        dtRealSec * TIME_SCALE,
        conditionConfig.speedFactor,
        roadLinesRef.current,
      );
      setTick((t) => (t + 1) % 1_000_000);
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [isRunning, conditionConfig.speedFactor]);

  const arrivals = useMemo(() => {
    void tick;
    return computeStopArrivals(
      selectedStopId,
      destinationStopId,
      busRuntimeRef.current,
      conditionConfig.speedFactor,
      roadLines,
    );
  }, [
    tick,
    selectedStopId,
    destinationStopId,
    conditionConfig.speedFactor,
    roadLines,
  ]);

  const handleStopSelect = useCallback((stopId: string) => {
    setSelectedStopId(stopId);
    setArrivalsOpen(true);
    const stop = ALL_STOPS.find((s) => s.id === stopId);
    if (stop) setFocusCoords([stop.lat, stop.lng]);
  }, []);

  const handleTogglePinStop = useCallback((stopId: string) => {
    setPinnedStopIds((prev) =>
      prev.includes(stopId) ? prev.filter((id) => id !== stopId) : [...prev, stopId],
    );
  }, []);

  const handleToggleDemoBoost = useCallback(() => {
    setDemoBoostActive((prev) => {
      const next = !prev;
      busRuntimeRef.current = setDemoBoost(busRuntimeRef.current, next);
      setTick((t) => t + 1);
      return next;
    });
  }, []);

  const handleReset = useCallback(() => {
    busRuntimeRef.current = createBuses();
    setDemoBoostActive(false);
    setCondition("normal");
    setStatusBanner("Simulation reset to fixed Kathmandu corridors (SIMULATED).");
    setTick((t) => t + 1);
  }, []);

  const handleApplyHold = useCallback((busId: number) => {
    busRuntimeRef.current = applyHold(busRuntimeRef.current, busId, 60);
    setStatusBanner(`Operator approved 60s hold on Bus B${busId} (SIMULATED).`);
    setTick((t) => t + 1);
  }, []);

  const handleVoiceAlert = useCallback((pair: BunchedPair) => {
    setStatusBanner(
      `Advisory: ${pair.routeId} Bus B${pair.trailerId} is ${pair.gapMeters}m behind B${pair.leaderId}. Recommended hold at ${pair.holdStopName}.`,
    );
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const msg = new SpeechSynthesisUtterance(
        `Bunching advisory on ${pair.routeId}. Recommend holding Bus ${pair.trailerId} at ${pair.holdStopName}.`,
      );
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(msg);
    }
  }, []);

  const handleDownloadGtfs = useCallback(async () => {
    setIsExporting(true);
    try {
      const result = await downloadGtfsZip();
      setStatusBanner(
        result.valid
          ? `GTFS export ready (${result.counts.stops} stops, ${result.counts.trips} trips).`
          : "GTFS export completed with validation warnings.",
      );
    } finally {
      setIsExporting(false);
    }
  }, []);

  const handleUserLocationChange = useCallback(
    (coords: LatLngTuple | null, heading: number | null) => {
      setUserLocation(coords);
      setUserHeadingDeg(heading);
    },
    [],
  );

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (authUser.trim() === "operator" && authPass.trim() === "operator") {
      setOperatorAuthed(true);
      setAuthError("");
    } else {
      setAuthError("Use demo credentials: operator / operator");
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0F172A] text-white">
      <header className="fixed inset-x-0 top-0 z-[1200] flex h-12 items-center justify-between border-b border-slate-800 bg-[#0F172A]/95 px-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#10B981]" />
          <span className="text-sm font-extrabold tracking-tight">GatiSutra</span>
          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
            SIMULATED DATA
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setArrivalsOpen((o) => !o)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              arrivalsOpen
                ? "bg-[#10B981] text-slate-950"
                : "bg-slate-800 text-white hover:bg-slate-700"
            }`}
          >
            Arrivals
          </button>

          <button
            type="button"
            onClick={() => setGuideOpen((g) => !g)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              guideOpen
                ? "bg-[#10B981] text-slate-950"
                : "bg-slate-800 text-white hover:bg-slate-700"
            }`}
          >
            Trip Guide
          </button>

          <button
            type="button"
            onClick={() => setOperatorOpen((o) => !o)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              operatorOpen
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-amber-300 hover:bg-slate-700"
            }`}
          >
            Operator
          </button>
        </div>
      </header>

      {statusBanner && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-[1200] -translate-x-1/2 rounded-full border border-emerald-400/40 bg-[#0F172A]/95 px-4 py-1.5 text-[11px] font-semibold text-emerald-200 shadow-xl">
          {statusBanner}
        </div>
      )}

      <main className="h-full w-full pt-12">
        <MapView
          buses={buses}
          bunchedBusIds={bunchedBusIds}
          activePlan={activePlan}
          userLocation={userLocation}
          userHeadingDeg={userHeadingDeg}
          focusCoords={focusCoords}
          onStopSelect={handleStopSelect}
        />
      </main>

      <StopArrivalsDrawer
        isOpen={arrivalsOpen}
        selectedStopId={selectedStopId}
        destinationStopId={destinationStopId}
        arrivals={arrivals}
        pinnedStopIds={pinnedStopIds}
        onSelectStop={setSelectedStopId}
        onSelectDestination={setDestinationStopId}
        onTogglePinStop={handleTogglePinStop}
        onClose={() => setArrivalsOpen(false)}
      />

      {guideOpen && (
        <WhiteCaneHUD
          speedFactor={conditionConfig.speedFactor}
          onPlanChange={setActivePlan}
          onUserLocationChange={handleUserLocationChange}
          onFocusCoords={setFocusCoords}
        />
      )}

      {operatorOpen && (
        <aside className="fixed bottom-0 right-0 top-12 z-[1150] flex w-80 max-w-[92vw] flex-col border-l border-slate-700 bg-white text-[#0F172A] shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-3 py-2.5 text-white">
            <div>
              <div className="text-xs font-extrabold">Operator Control</div>
              <div className="text-[10px] text-emerald-300">
                Human-in-the-loop · SIMULATED
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOperatorOpen(false)}
              className="rounded border border-slate-600 px-2 py-0.5 text-[11px] font-bold hover:bg-slate-800"
            >
              Close
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {!operatorAuthed ? (
              <form onSubmit={handleAuthSubmit} className="space-y-3 p-4">
                <p className="text-xs text-slate-600">
                  Enter demo operator credentials to inspect bunching alerts and
                  approve holds.
                </p>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">
                    Username
                  </label>
                  <input
                    type="text"
                    value={authUser}
                    onChange={(e) => setAuthUser(e.target.value)}
                    placeholder="operator"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">
                    Password
                  </label>
                  <input
                    type="password"
                    value={authPass}
                    onChange={(e) => setAuthPass(e.target.value)}
                    placeholder="operator"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                {authError && (
                  <p className="text-[11px] font-semibold text-rose-600">
                    {authError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#10B981] py-2 text-xs font-extrabold text-slate-950"
                >
                  Unlock Console
                </button>
              </form>
            ) : (
              <Sidebar
                buses={buses}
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
            )}
          </div>
        </aside>
      )}
    </div>
  );
}