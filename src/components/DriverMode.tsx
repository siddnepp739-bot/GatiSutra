import { useEffect, useRef, useState } from "react";
import { ALL_STOPS, haversineMeters } from "@/lib/network";

const LOG_KEY = "gatisutra_trip_log";
const HEADER = "trip_id,time,lat,lng,speed_kmh,accuracy_m,stop_id";
const ARRIVE_M = 80; // announce inside this radius
const LEAVE_M = 150; // forget the stop outside this radius
const MAX_ACCURACY_M = 60; // ignore weaker fixes for announcements
const LOG_EVERY_MS = 3000;

// Stops without a Nepali name here are spoken with their English name.
const NEPALI: Record<string, string> = {
  Ratnapark: "रत्नपार्क",
  Maitighar: "माइतीघर",
  "New Baneshwor": "नयाँ बानेश्वर",
  Tinkune: "तीनकुने",
  Koteshwor: "कोटेश्वर",
  Jadibuti: "जडीबुटी",
  Tripureshwor: "त्रिपुरेश्वर",
  Teku: "टेकु",
  Kalimati: "कालिमाटी",
  Kalanki: "कलंकी",
  Thapathali: "थापाथली",
  Kupondole: "कुपण्डोल",
  Pulchowk: "पुल्चोक",
  Lagankhel: "लगनखेल",
};

function loadLog(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export default function DriverMode() {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("Mount the phone, then start before you drive.");
  const [stopName, setStopName] = useState("");
  const [points, setPoints] = useState(() => loadLog().length);
  const [voiceNote, setVoiceNote] = useState("");

  const rows = useRef<string[]>(loadLog());
  const audio = useRef<HTMLAudioElement | null>(null);

  // Recorded clip at /audio/<key>.mp3 first, phone's text-to-speech if missing.
  function announce(key: string, text: string) {
    const player = (audio.current ??= new Audio());
    player.src = `/audio/${key}.mp3`;
    player.play().catch(() => {
      if (!("speechSynthesis" in window)) {
        setVoiceNote("This phone cannot speak. Add MP3 clips.");
        return;
      }
      const voices = window.speechSynthesis.getVoices();
      const voice =
        voices.find((v) => v.lang.startsWith("ne")) ??
        voices.find((v) => v.lang.startsWith("hi"));
      if (!voice) setVoiceNote("No Nepali voice found. Add MP3 clips to public/audio.");
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang ?? "ne-NP";
      if (voice) u.voice = voice;
      window.speechSynthesis.speak(u);
    });
  }

  useEffect(() => {
    if (!active) return;
    const tripId = new Date().toISOString();
    let atStop: string | null = null;
    let lastLog = 0;
    let lock: { release: () => Promise<void> } | null = null;
    let ended = false;

    // Keep the screen on so the browser does not pause GPS.
    const keepAwake = async () => {
      try {
        const next = await (navigator as any).wakeLock?.request("screen");
        if (ended) next?.release();
        else lock = next ?? null;
      } catch {
        setVoiceNote("Turn off screen timeout so tracking does not stop.");
      }
    };
    const onVisible = () => document.visibilityState === "visible" && keepAwake();
    keepAwake();
    document.addEventListener("visibilitychange", onVisible);

    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const here: [number, number] = [coords.latitude, coords.longitude];
        const nearest = ALL_STOPS.map((s) => ({
          stop: s,
          d: haversineMeters(here, [s.lat, s.lng]),
        })).sort((a, b) => a.d - b.d)[0];

        setStatus(`Tracking. GPS accurate to ${Math.round(coords.accuracy)} m.`);

        const good = coords.accuracy <= MAX_ACCURACY_M;
        if (good && nearest.d <= ARRIVE_M && atStop !== nearest.stop.id) {
          atStop = nearest.stop.id;
          setStopName(nearest.stop.name);
          const name = NEPALI[nearest.stop.name] ?? nearest.stop.name;
          announce(nearest.stop.id, `${name} आइपुग्यो।`);
        } else if (atStop && (nearest.stop.id !== atStop || nearest.d > LEAVE_M)) {
          atStop = null;
          setStopName("");
        }

        if (timestamp - lastLog >= LOG_EVERY_MS) {
          lastLog = timestamp;
          const kmh = coords.speed == null ? "" : (coords.speed * 3.6).toFixed(1);
          rows.current.push(
            [
              tripId,
              new Date(timestamp).toISOString(),
              coords.latitude,
              coords.longitude,
              kmh,
              Math.round(coords.accuracy),
              atStop ?? "",
            ].join(","),
          );
          setPoints(rows.current.length);
          try {
            localStorage.setItem(LOG_KEY, JSON.stringify(rows.current));
          } catch {
            setVoiceNote("Phone storage is full. Download the log after this trip.");
          }
        }
      },
      (err) =>
        setStatus(
          err.code === err.PERMISSION_DENIED
            ? "Location is blocked. Allow it in browser settings, then start again."
            : "Searching for GPS signal.",
        ),
      { enableHighAccuracy: true, maximumAge: 1000 },
    );

    return () => {
      ended = true;
      navigator.geolocation.clearWatch(watch);
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release();
    };
  }, [active]);

  function toggle() {
    if (!active) {
      if (!navigator.geolocation) {
        setStatus("This browser has no GPS support.");
        return;
      }
      announce("start", "यात्रा सुरु भयो।"); // the tap also unlocks audio
      setStatus("Searching for GPS signal.");
    } else {
      setStatus("Trip ended.");
      setStopName("");
    }
    setActive(!active);
  }

  function download() {
    const blob = new Blob([[HEADER, ...rows.current].join("\n")], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "gatisutra_trips.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <main className="flex min-h-screen flex-col justify-between gap-6 bg-slate-950 p-6 text-white">
      <header>
        <h1 className="text-xl font-extrabold">GatiSutra driver mode</h1>
        <p className="mt-1 text-slate-300">
          Audio only while driving. Do not touch the screen until parked.
        </p>
      </header>

      <section aria-live="polite" className="text-center">
        <p className="text-5xl font-extrabold">
          {stopName || (active ? "On the road" : "Ready")}
        </p>
        <p className="mt-3 text-slate-300">{status}</p>
        {voiceNote && <p className="mt-2 text-amber-300">{voiceNote}</p>}
      </section>

      <footer className="space-y-3">
        <button
          type="button"
          onClick={toggle}
          className="w-full rounded-2xl bg-sky-400 py-6 text-2xl font-extrabold text-slate-950"
        >
          {active ? "End trip (when parked)" : "Start trip"}
        </button>
        {!active && points > 0 && (
          <button
            type="button"
            onClick={download}
            className="w-full rounded-2xl border border-slate-600 py-3 font-bold"
          >
            Download trip log ({points} points)
          </button>
        )}
      </footer>
    </main>
  );
}