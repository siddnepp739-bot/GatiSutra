import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ALL_STOPS, NETWORK_ROUTES, type LatLngTuple } from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";
import type { TripPlan } from "@/lib/tripPlanner";

interface MapViewProps {
  buses: BusSnapshot[];
  bunchedBusIds: Set<number>;
  activePlan?: TripPlan | null;
}

export default function MapView({
  buses,
  bunchedBusIds,
  activePlan,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const busLayerRef = useRef<L.LayerGroup | null>(null);
  const planLayerRef = useRef<L.LayerGroup | null>(null);

  // Initialize map + static routes & stops once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [27.692, 85.322],
      zoom: 13,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    // Draw all corridors (RJ1, RK2, ML3)
    for (const route of NETWORK_ROUTES) {
      L.polyline(route.polyline, {
        color: route.color,
        weight: 4,
        opacity: 0.55,
      })
        .bindTooltip(`${route.shortName}: ${route.longName}`)
        .addTo(map);
    }

    // Draw all stops
    for (const stop of ALL_STOPS) {
      L.circleMarker([stop.lat, stop.lng], {
        radius: 5,
        color: "#0f172a",
        weight: 1.5,
        fillColor: "#ffffff",
        fillOpacity: 1,
      })
        .bindTooltip(`${stop.id} · ${stop.name}`)
        .addTo(map);
    }

    busLayerRef.current = L.layerGroup().addTo(map);
    planLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update live bus markers
  useEffect(() => {
    const layer = busLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const bus of buses) {
      const isBunched = bunchedBusIds.has(bus.id);
      if (isBunched) {
        L.circleMarker([bus.lat, bus.lng], {
          radius: 15,
          color: "#ef4444",
          weight: 2,
          fillColor: "#ef4444",
          fillOpacity: 0.18,
        }).addTo(layer);
      }

      L.circleMarker([bus.lat, bus.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: bus.color,
        fillOpacity: 1,
      })
        .bindTooltip(
          `Bus ${bus.id} · ${bus.nearestStop.name} (${bus.speedKph} km/h)${
            bus.isHolding ? " · HOLDING" : ""
          }`,
        )
        .addTo(layer);
    }
  }, [buses, bunchedBusIds]);

  // Highlight active trip plan (dashed walking lines + highlighted bus legs)
  useEffect(() => {
    const layer = planLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!activePlan) return;

    for (const step of activePlan.steps) {
      if (step.type === "walk" && step.path.length >= 2) {
        L.polyline(step.path as LatLngTuple[], {
          color: "#0f172a",
          weight: 4,
          opacity: 0.85,
          dashArray: "6, 8",
        })
          .bindTooltip(`Walk: ${step.distanceMeters} m (~${step.minutes} min)`)
          .addTo(layer);
      } else if (step.type === "bus") {
        const fromIdx = step.route.stopIds.indexOf(step.fromStop.id);
        const toIdx = step.route.stopIds.indexOf(step.toStop.id);
        const legStopIds =
          fromIdx <= toIdx
            ? step.route.stopIds.slice(fromIdx, toIdx + 1)
            : step.route.stopIds.slice(toIdx, fromIdx + 1).reverse();

        const legCoords: LatLngTuple[] = legStopIds
          .map((id) => ALL_STOPS.find((s) => s.id === id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
          .map((s) => [s.lat, s.lng]);

        if (legCoords.length >= 2) {
          L.polyline(legCoords, {
            color: step.route.color,
            weight: 7,
            opacity: 0.95,
          }).addTo(layer);
        }
      }
    }
  }, [activePlan]);

  return <div ref={containerRef} className="h-full w-full" />;
}