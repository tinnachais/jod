'use client';

import 'leaflet/dist/leaflet.css';
import type * as Leaflet from 'leaflet';
import { useEffect, useRef } from 'react';
import type { Point, SiteSummary } from '@/lib/api';
import { TILE_ATTRIBUTION, TILE_URL, TONE, availabilityHeadline, pinLabel } from '@/lib/format';

/**
 * Results map. Pins show the free count (or เต็ม / ?) and the status colour; clicking one selects the site.
 * `focus` moves the view (new object = new move); user pans are reported through onMove.
 */
export default function ExploreMap({
  sites,
  active,
  me,
  focus,
  onMove,
  onSelect,
}: {
  sites: SiteSummary[];
  active: string | null;
  me: Point | null;
  focus: { point: Point; zoom?: number } | null;
  onMove: (center: Point) => void;
  onSelect: (id: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const cb = useRef({ onMove, onSelect });
  cb.current = { onMove, onSelect };
  const draw = useRef<() => void>(() => {});

  draw.current = () => {
    const L = lib.current;
    const g = layer.current;
    if (!L || !g) return;
    g.clearLayers();
    if (me) {
      L.marker([me.lat, me.lng], {
        icon: L.divIcon({ className: 'pin-icon', html: '<span class="me"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
        keyboard: false,
        title: 'ตำแหน่งของคุณ',
      }).addTo(g);
    }
    for (const s of sites) {
      const tone = TONE[s.availability.state];
      const isActive = s.id === active;
      const mk = L.marker([s.point.lat, s.point.lng], {
        icon: L.divIcon({
          className: 'pin-icon',
          html: `<span class="spot ${tone}${isActive ? ' active' : ''}">${pinLabel(s.availability)}</span>`,
          iconSize: [44, 30],
          iconAnchor: [22, 15],
        }),
        title: `${s.name} · ${availabilityHeadline(s.availability)}`,
        zIndexOffset: isActive ? 1000 : 0,
      }).addTo(g);
      mk.on('click', () => cb.current.onSelect(s.id));
    }
  };

  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((mod) => {
      if (cancelled || !el.current || map.current) return;
      const L = mod.default;
      lib.current = L;
      const start = focus?.point ?? { lat: 13.7466, lng: 100.5347 };
      const m = L.map(el.current, { center: [start.lat, start.lng], zoom: focus?.zoom ?? 14 });
      // OSM tile policy wants a Referer; send only the origin.
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, referrerPolicy: 'strict-origin' }).addTo(m);
      m.attributionControl.setPrefix(false);
      m.on('moveend', () => {
        const c = m.getCenter();
        cb.current.onMove({ lat: c.lat, lng: c.lng });
      });
      layer.current = L.layerGroup().addTo(m);
      map.current = m;
      draw.current();
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // Created once; later changes are handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw.current();
  });

  useEffect(() => {
    if (focus && map.current) map.current.flyTo([focus.point.lat, focus.point.lng], focus.zoom ?? map.current.getZoom(), { duration: 0.6 });
  }, [focus]);

  return <div ref={el} className="mapcanvas" role="region" aria-label="แผนที่ลานจอด" />;
}
