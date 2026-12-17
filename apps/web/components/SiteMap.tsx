'use client';

import 'leaflet/dist/leaflet.css';
import type * as Leaflet from 'leaflet';
import { useEffect, useRef } from 'react';
import type { Point } from '@/lib/api';
import { TILE_ATTRIBUTION, TILE_URL } from '@/lib/format';

/** Read-only map of a site pin and its numbered entrances. */
export default function SiteMap({ site, entrances }: { site: Point; entrances: { point: Point; name: string }[] }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let m: Leaflet.Map | null = null;
    let cancelled = false;
    void import('leaflet').then((mod) => {
      if (cancelled || !el.current) return;
      const L = mod.default;
      m = L.map(el.current, { center: [site.lat, site.lng], zoom: 17, scrollWheelZoom: false });
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, referrerPolicy: 'strict-origin' }).addTo(m);
      m.attributionControl.setPrefix(false);
      L.marker([site.lat, site.lng], {
        icon: L.divIcon({ className: 'pin-icon', html: '<span class="pin site"></span>', iconSize: [28, 28], iconAnchor: [14, 28] }),
        title: 'ลานจอด',
      }).addTo(m);
      entrances.forEach((e, i) => {
        L.marker([e.point.lat, e.point.lng], {
          icon: L.divIcon({ className: 'pin-icon', html: `<span class="pin gate">${i + 1}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
          title: e.name,
        })
          .bindTooltip(e.name, { direction: 'top', offset: [0, -12] })
          .addTo(m!);
      });
      const pts: [number, number][] = [[site.lat, site.lng], ...entrances.map((e): [number, number] => [e.point.lat, e.point.lng])];
      if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17 });
    });
    return () => {
      cancelled = true;
      m?.remove();
    };
  }, [site, entrances]);

  return <div ref={el} className="sitemap" role="region" aria-label="แผนที่ลานจอดและทางเข้า" />;
}
