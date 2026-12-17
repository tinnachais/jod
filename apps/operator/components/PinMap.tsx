'use client';

import 'leaflet/dist/leaflet.css';
import type * as Leaflet from 'leaflet';
import { useEffect, useRef } from 'react';

type Pt = { lat: number; lng: number };

/** Max distance of an entrance from the site pin; mirrors submitProblems() in the API. */
const ENTRANCE_RADIUS_M = 1500;

// Dev tiles default to OpenStreetMap (decision O2: production provider not chosen yet).
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '© ผู้ร่วมให้ข้อมูล <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Map for placing the site pin (mode "site": click or drag) and the entrances (mode "entrances": drag a numbered pin).
 * The coordinate inputs stay the source of truth; this only calls back with rounded points.
 */
export default function PinMap({
  site,
  entrances,
  mode,
  readOnly,
  onSite,
  onEntrance,
}: {
  site: Pt;
  entrances: { point: Pt; label: string }[];
  mode: 'site' | 'entrances';
  readOnly: boolean;
  onSite?: (p: Pt) => void;
  onEntrance?: (index: number, p: Pt) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  // Latest props for Leaflet event handlers registered once.
  const props = useRef({ mode, readOnly, onSite, onEntrance });
  props.current = { mode, readOnly, onSite, onEntrance };
  const draw = useRef<() => void>(() => {});

  draw.current = () => {
    const L = lib.current;
    const m = map.current;
    const g = layer.current;
    if (!L || !m || !g) return;
    g.clearLayers();
    L.circle([site.lat, site.lng], {
      radius: ENTRANCE_RADIUS_M,
      color: '#0A4A3E',
      weight: 1,
      dashArray: '4 6',
      fillOpacity: mode === 'entrances' ? 0.04 : 0,
      opacity: mode === 'entrances' ? 0.6 : 0.25,
      interactive: false,
    }).addTo(g);
    const siteMarker = L.marker([site.lat, site.lng], {
      icon: L.divIcon({ className: 'pin-icon', html: '<span class="pin site"></span>', iconSize: [28, 28], iconAnchor: [14, 28] }),
      draggable: mode === 'site' && !readOnly,
      keyboard: mode === 'site',
      title: 'หมุดลานจอด',
      zIndexOffset: mode === 'site' ? 1000 : 0,
    }).addTo(g);
    siteMarker.on('dragend', () => {
      const p = siteMarker.getLatLng();
      props.current.onSite?.({ lat: round6(p.lat), lng: round6(p.lng) });
    });
    entrances.forEach((e, i) => {
      const mk = L.marker([e.point.lat, e.point.lng], {
        icon: L.divIcon({ className: 'pin-icon', html: `<span class="pin gate">${i + 1}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
        draggable: mode === 'entrances' && !readOnly,
        title: e.label || `ทางเข้า ${i + 1}`,
        opacity: mode === 'entrances' ? 1 : 0.7,
        zIndexOffset: mode === 'entrances' ? 1000 : 0,
      }).addTo(g);
      mk.bindTooltip(e.label || `ทางเข้า ${i + 1}`, { direction: 'top', offset: [0, -12] });
      mk.on('dragend', () => {
        const p = mk.getLatLng();
        props.current.onEntrance?.(i, { lat: round6(p.lat), lng: round6(p.lng) });
      });
    });
  };

  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((mod) => {
      if (cancelled || !el.current || map.current) return;
      const L = mod.default;
      lib.current = L;
      const m = L.map(el.current, { center: [site.lat, site.lng], zoom: 17, scrollWheelZoom: false });
      // Tile servers (OSM policy) require a Referer; the page itself sends none, so allow the origin for tiles only.
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, referrerPolicy: 'strict-origin' }).addTo(m);
      m.attributionControl.setPrefix(false);
      m.on('click', (ev: Leaflet.LeafletMouseEvent) => {
        const c = props.current;
        if (c.mode === 'site' && !c.readOnly) c.onSite?.({ lat: round6(ev.latlng.lat), lng: round6(ev.latlng.lng) });
      });
      layer.current = L.layerGroup().addTo(m);
      map.current = m;
      draw.current();
      // Show every pin when opening (an entrance may sit away from the site pin).
      const pts: [number, number][] = [[site.lat, site.lng], ...entrances.map((e): [number, number] => [e.point.lat, e.point.lng])];
      if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17 });
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // The map is created once; later prop changes are handled by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw.current();
    const m = map.current;
    // Typed/pasted coordinates may land off-screen: bring the site pin back into view.
    if (m && !m.getBounds().contains([site.lat, site.lng])) m.panTo([site.lat, site.lng]);
  });

  return (
    <div className="pinmap">
      <div ref={el} className="pinmap-canvas" aria-label="แผนที่ตำแหน่งหมุด" />
      <p className="hint">
        {readOnly
          ? 'ดูอย่างเดียว'
          : mode === 'site'
            ? 'คลิกบนแผนที่หรือลากหมุดเพื่อวางตำแหน่งลาน · เส้นประคือระยะ 1.5 กม. ที่ทางเข้าต้องอยู่ภายใน'
            : 'ลากหมุดตัวเลขไปที่ประตูจริงของแต่ละทางเข้า · หมุดเขียวคือตำแหน่งลาน'}
      </p>
    </div>
  );
}
