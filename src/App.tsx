import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MapView from "@/components/MapView";
import Sidebar from "@/components/Sidebar";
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

function speakHoldAlert(pair: BunchedPair) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(
    `Attention Bus ${pair.trailerId}. Please hold at ${pair.holdStopName} for 1 minute to restore spacing.`,
  );
  utterance.rate = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export default function App() {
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
      <main className="h-full flex-1">
        <MapView buses={snapshots} bunchedBusIds={bunchedBusIds} />
      </main>
    </div>
  );
}
