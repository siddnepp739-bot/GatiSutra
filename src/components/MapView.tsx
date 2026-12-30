import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ROUTE_POINTS, STOPS } from "@/lib/route";
import type { BusSnapshot } from "@/lib/simulation";

interface MapViewProps {
  buses: BusSnapshot[];
  bunchedBusIds: Set<number>;
}

export default function MapView({ buses, bunchedBusIds }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const busMarkersRef = useRef<Map<number, L.Marker>>(new Map());
  const busesRef = useRef<BusSnapshot[]>(buses);
  busesRef.current = buses;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [27.6945, 85.336],
      zoom: 14,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const route = L.polyline(ROUTE_POINTS, {
      color: "#1d4ed8",
      weight: 5,
      opacity: 0.85,
      lineJoin: "round",
    }).addTo(map);

    L.polyline(ROUTE_POINTS, {
      color: "#93c5fd",
      weight: 2,
      opacity: 0.9,
      dashArray: "6 8",
    }).addTo(map);

    const stopIcon = (stop: (typeof STOPS)[number]) =>
      L.divIcon({
        className: "",
        html: `
          <div class="gs-stop">
            <div class="gs-stop-dot"></div>
            <div class="gs-stop-label">${stop.name}</div>
          </div>
        `,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });

    STOPS.forEach((stop) => {
      L.marker([stop.lat, stop.lng], { icon: stopIcon(stop) }).addTo(map);
    });

    map.fitBounds(route.getBounds(), { padding: [50, 50] });

    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      busMarkersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const seen = new Set<number>();
    for (const bus of buses) {
      let marker = busMarkersRef.current.get(bus.id);
      const bunched = bunchedBusIds.has(bus.id);
      const stateKey = `${bunched ? 1 : 0}-${bus.isHolding ? 1 : 0}`;
      if (!marker) {
        marker = L.marker([bus.lat, bus.lng], {
          icon: busIcon(bus, bunched),
          zIndexOffset: 1000,
        }).addTo(layer);
        marker.stateKey = stateKey;
        busMarkersRef.current.set(bus.id, marker);
      } else {
        marker.setLatLng([bus.lat, bus.lng]);
        if (marker.stateKey !== stateKey) {
          marker.setIcon(busIcon(bus, bunched));
          marker.stateKey = stateKey;
        }
      }
      seen.add(bus.id);
    }
    for (const [id, marker] of busMarkersRef.current) {
      if (!seen.has(id)) {
        layer.removeLayer(marker);
        busMarkersRef.current.delete(id);
      }
    }
  }, [buses, bunchedBusIds]);

  return <div ref={containerRef} className="h-full w-full" />;
}

declare module "leaflet" {
  interface Marker {
    stateKey?: string;
  }
}

function busIcon(bus: BusSnapshot, bunched: boolean) {
  return L.divIcon({
    className: "",
    html: `
      <div class="gs-bus ${bunched ? "gs-bus-bunched" : ""}" style="--bus-color:${bus.color}">
        <div class="gs-bus-icon">${bus.id}</div>
        <div class="gs-bus-speed">${bus.isHolding ? "HOLD" : Math.round(bus.speedKph)}</div>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}
