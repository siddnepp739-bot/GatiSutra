import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  ALL_STOPS,
  NETWORK_ROUTES,
  hydrateRoadPolylines,
  type LatLngTuple,
} from "@/lib/network";
import type { BusSnapshot } from "@/lib/simulation";
import type { TripPlan } from "@/lib/tripPlanner";

interface MapViewProps {
  buses: BusSnapshot[];
  bunchedBusIds: Set<number>;
  activePlan?: TripPlan | null;
  userLocation?: LatLngTuple | null;
  userHeadingDeg?: number | null;
  focusCoords?: LatLngTuple | null;
  onStopSelect?: (stopId: string) => void;
}

function createBusIcon(
  id: number,
  color: string,
  isBunched: boolean,
  isHolding: boolean,
) {
  const ring = isBunched
    ? "box-shadow: 0 0 0 6px rgba(239,68,68,0.28);"
    : "box-shadow: 0 6px 16px rgba(15,23,42,0.28);";
  const badge = isHolding ? "HOLD" : `B${id}`;

  return L.divIcon({
    className: "gatisutra-bus-marker",
    iconSize: [44, 28],
    iconAnchor: [22, 14],
    html: `
      <div style="
        display:flex;align-items:center;gap:4px;
        padding:3px 7px;border-radius:999px;
        background:${color};color:#fff;border:2px solid #fff;
        font:700 11px/1 system-ui,-apple-system,sans-serif;
        ${ring}white-space:nowrap;
      ">
        <span>🚌</span>
        <span>${badge}</span>
      </div>
    `,
  });
}

function createUserIcon(headingDeg: number | null | undefined) {
  const rotation = typeof headingDeg === "number" ? headingDeg : 0;
  const cone =
    typeof headingDeg === "number"
      ? `<div style="
            position:absolute;top:-22px;left:50%;width:0;height:0;
            transform:translateX(-50%) rotate(${rotation}deg);
            transform-origin:50% 34px;
            border-left:14px solid transparent;
            border-right:14px solid transparent;
            border-bottom:24px solid rgba(37,99,235,0.28);
            pointer-events:none;
          "></div>`
      : "";

  return L.divIcon({
    className: "gatisutra-user-marker",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        ${cone}
        <div style="
          width:16px;height:16px;border-radius:999px;
          background:#2563eb;border:3px solid #ffffff;
          box-shadow:0 0 0 6px rgba(37,99,235,0.22);
        "></div>
      </div>
    `,
  });
}

export default function MapView({
  buses,
  bunchedBusIds,
  activePlan,
  userLocation,
  userHeadingDeg,
  focusCoords,
  onStopSelect,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const busLayerRef = useRef<L.LayerGroup | null>(null);
  const planLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onStopSelectRef = useRef(onStopSelect);

  useEffect(() => {
    onStopSelectRef.current = onStopSelect;
  }, [onStopSelect]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [27.694, 85.312],
      zoom: 13,
      zoomControl: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const routeLayer = L.layerGroup().addTo(map);
    routeLayerRef.current = routeLayer;

    const drawRoutes = () => {
      routeLayer.clearLayers();
      for (const route of NETWORK_ROUTES) {
        L.polyline(route.polyline, {
          color: route.color,
          weight: 4,
          opacity: 0.45,
        })
          .bindTooltip(`${route.shortName} · ${route.longName}`)
          .addTo(routeLayer);
      }
    };

    drawRoutes();
    void hydrateRoadPolylines().then((didUpdate) => {
      if (didUpdate) drawRoutes();
    });

    for (const stop of ALL_STOPS) {
      L.circleMarker([stop.lat, stop.lng], {
        radius: 7,
        color: "#0f172a",
        weight: 2,
        fillColor: "#ffffff",
        fillOpacity: 1,
      })
        .bindTooltip(`${stop.name} Stop · Tap for arrivals`)
        .on("click", () => {
          onStopSelectRef.current?.(stop.id);
        })
        .addTo(map);
    }

    planLayerRef.current = L.layerGroup().addTo(map);
    busLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = busLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const bus of buses) {
      const marker = L.marker([bus.lat, bus.lng], {
        icon: createBusIcon(
          bus.id,
          bus.color,
          bunchedBusIds.has(bus.id),
          bus.isHolding,
        ),
        zIndexOffset: 500,
      });

      marker.bindTooltip(
        `Bus B${bus.id} · Near ${bus.nearestStop.name} (${bus.speedKph} km/h)`,
      );
      marker.addTo(layer);
    }
  }, [buses, bunchedBusIds]);

  useEffect(() => {
    const layer = planLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!activePlan) return;

    for (const step of activePlan.steps) {
      if (step.type === "walk" && step.path.length >= 2) {
        L.polyline(step.path as LatLngTuple[], {
          color: "#0f172a",
          weight: 5,
          opacity: 0.9,
          dashArray: "8, 10",
        })
          .bindTooltip(`Walk ${step.distanceMeters} m (~${step.minutes} min)`)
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
            weight: 8,
            opacity: 0.95,
          }).addTo(layer);
        }
      }
    }
  }, [activePlan]);

  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!userLocation) return;

    L.marker(userLocation, {
      icon: createUserIcon(userHeadingDeg),
      zIndexOffset: 1000,
    })
      .bindTooltip("You are here")
      .addTo(layer);
  }, [userLocation, userHeadingDeg]);

  useEffect(() => {
    if (!focusCoords || !mapRef.current) return;
    mapRef.current.panTo(focusCoords, { animate: true });
  }, [focusCoords]);

  return <div ref={containerRef} className="h-full w-full" />;
}