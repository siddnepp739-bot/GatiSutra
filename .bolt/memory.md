# Project memory

## Product intent & audience

- **GatiSutra** — prototype web app for Kathmandu public bus dispatch & headway control (transit operations audience).
- Single corridor simulation (Ratnapark → Jadibuti), fully client-side. Excluded: charts, login/auth, backend, extra pages.
- Core feature: real-time Headway & Bunching Engine — bunching detection, Active Alerts panel with Apply Hold and Voice Alert actions.
- GTFS export added for pitch demos; planned future: headway metrics expansion, multiple corridors.
- Key demo flow: the pitch relies on reliably producing exactly ONE clean bunching event (Bus 2 catching Bus 1).

## Brand personality & voice

- Clean, modern, operations-console feel ("GatiSutra Control" as UI title); functional but polished tone.

## Visual design & UX direction

- Layout: fixed ~300px left sidebar + full-height Leaflet map (OpenStreetMap tiles), centered on Kathmandu (27.702, 85.325), auto-fitted to corridor.
- Route: solid blue polyline with 6 labeled stop markers (Ratnapark, Maitighar, New Baneshwor, Tinkune, Koteshwor, Jadibuti).
- Buses: circular numbered icons (1–6) with live speed badges; bunched buses get a pulsing red ring; held buses show a "HOLDING" badge on marker and sidebar card.
- Sidebar order: title → controls (Play/Pause, Reset, **Trigger Demo Bunch** / "Stop Demo Boost" while active) → Traffic/Weather toggle → Active Alerts → Fleet list → Download GTFS .zip button.
- Active Alerts: green "All buses evenly spaced" badge when healthy; red alert card naming the bunched pair, gap in minutes/meters (never negative), recommended fix, with "Apply Hold" and "Voice Alert" buttons.
- Performance pattern: Leaflet marker icons only re-render on state change (hold/bunching), not every frame, to avoid restarting the CSS pulse animation.

## Decisions, constraints & rationale

- Stack: Vite + React + Tailwind; Leaflet and JSZip are the only added packages. `@/` alias per global instructions (see `.bolt/prompt`).
- Speeds tuned for realism: all buses at 28–30 km/h except Bus 2 at 38 km/h, which gradually closes on Bus 1 to create one bunching event. Buses 1–3 start evenly spaced toward Jadibuti, 4–6 toward Ratnapark (replaces earlier 2-fast-bus seeding).
- Detection: BUNCHED fires only under 350 m or under 1.2 min, and only between buses in the exact same direction (prevents opposing-direction false alarms). Gap distance and time both use `Math.abs` — negative values impossible.
- Trigger Demo Bunch: boosts Bus 2 on demand (~54 km/h); toggle to stop; Reset clears it. Cleanest demo moment is when Bus 2 is behind Bus 1 heading toward Jadibuti.
- Apply Hold: pauses the trailing faster bus for 10 simulation seconds (represents a 60s hold), speed drops to 0 km/h; simulation runs ~4x real time so bunching develops quickly.
- Voice Alert: browser `window.speechSynthesis`; no external TTS dependency.
- Traffic/Weather conditions are a global speed multiplier (Normal 1x, Rush Hour 0.6x, Heavy Rain 0.45x) wired into the simulation engine; displayed speeds and gap math derive from live scaled values.
- Simulation is client-side and in-memory (React state + animation loop); buses interpolate along polyline, bouncing at endpoints.
- GTFS export (JSZip): stops/routes/trips/stop_times/agency from real corridor coordinates, one outbound + one inbound trip, downloads as `gatisutra_gtfs.zip`. Assumption: flat 5-minute running time per stop pair (demo-grade).
- Code modular: route data, simulation engine (hold state + condition multiplier), detection logic, map components, alerts UI, GTFS generator, sidebar; no authentication in scope.

## Open questions & assumptions

- With same-direction-only detection, demo timing matters: Bus 2's catch-up window depends on direction/position — may need UI hint or auto-alignment for foolproof pitch demos.
- Direction/loop convention for buses may need formalizing for future headway math and multiple corridors.
- Corridor data is hard-coded; multiple-corridor support will need a route data model.
- GTFS flat 5-min segment times: acceptable for pitch; revisit if export grows.
- New evenly-spaced start + single fast bus may make natural bunching rarer by design — confirm the organic event still appears within a reasonable demo timeframe without the trigger button.