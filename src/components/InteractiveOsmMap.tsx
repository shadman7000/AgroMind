"use client";

import { useEffect, useRef } from "react";
import type L from "leaflet";
import "leaflet/dist/leaflet.css";

type Props = {
  latitude: number;
  longitude: number;
  onPick: (latitude: number, longitude: number) => void;
};

export function InteractiveOsmMap({ latitude, longitude, onPick }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPick);
  const initialCoordsRef = useRef({ latitude, longitude });

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let active = true;
    const container = containerRef.current;
    if (!container) return;

    void import("leaflet").then((leafletModule) => {
      if (!active || !containerRef.current) return;
      const Leaflet = leafletModule.default;

      const { latitude: initLat, longitude: initLon } = initialCoordsRef.current;
      const map = Leaflet.map(containerRef.current, {
        center: [initLat, initLon],
        zoom: 12,
        zoomControl: true,
      });

      Leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = Leaflet.divIcon({
        className: "agromind-map-pin",
        html: '<div style="width:18px;height:18px;border-radius:9999px;background:#c83e2b;border:3px solid #161514;box-shadow:0 2px 6px rgba(0,0,0,0.45);"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const marker = Leaflet.marker([initLat, initLon], {
        draggable: true,
        icon: pinIcon,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onPickRef.current(
          Number(pos.lat.toFixed(4)),
          Number(pos.lng.toFixed(4)),
        );
      });

      map.on("click", (event: L.LeafletMouseEvent) => {
        const lat = Number(event.latlng.lat.toFixed(4));
        const lon = Number(event.latlng.lng.toFixed(4));
        marker.setLatLng([lat, lon]);
        onPickRef.current(lat, lon);
      });

      mapRef.current = map;
      markerRef.current = marker;

      // Ensure tiles size properly inside modal animations.
      setTimeout(() => {
        if (active) map.invalidateSize();
      }, 80);
    });

    return () => {
      active = false;
      markerRef.current = null;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    const current = markerRef.current.getLatLng();
    if (
      Math.abs(current.lat - latitude) > 0.0001 ||
      Math.abs(current.lng - longitude) > 0.0001
    ) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapRef.current.setView([latitude, longitude], mapRef.current.getZoom(), {
        animate: true,
      });
    }
  }, [latitude, longitude]);

  return (
    <div
      ref={containerRef}
      className="h-60 w-full bg-[var(--parchment)]"
      style={{ zIndex: 0 }}
    />
  );
}
