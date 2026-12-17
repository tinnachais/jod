'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { searchSites, type Point, type SiteSummary } from '@/lib/api';
import { OPERATING, TONE, availabilityHeadline, distance } from '@/lib/format';

const ExploreMap = dynamic(() => import('./ExploreMap'), { ssr: false });

/** Default view: central Bangkok (the pilot area). */
const START: Point = { lat: 13.7466, lng: 100.5347 };
const REFRESH_MS = 30_000;
/** Map moves smaller than this do not offer "search this area". */
const MOVE_THRESHOLD_M = 400;

type Filters = { availableOnly: boolean; openOnly: boolean; evOnly: boolean };

export default function Explore() {
  const [origin, setOrigin] = useState<Point>(START);
  const [center, setCenter] = useState<Point>(START);
  const [me, setMe] = useState<Point | null>(null);
  const [focus, setFocus] = useState<{ point: Point; zoom?: number } | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>({ availableOnly: false, openOnly: false, evOnly: false });
  const [sites, setSites] = useState<SiteSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLAnchorElement>());

  const load = useCallback(
    (signal?: AbortSignal) =>
      searchSites({ ...origin, q: q || undefined, ...filters }, signal)
        .then((items) => {
          setSites(items);
          setError(null);
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== 'AbortError') setError('โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง');
        }),
    [origin, q, filters],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    // Counts change constantly: refresh while the page is visible.
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load(ac.signal);
    }, REFRESH_MS);
    return () => {
      ac.abort();
      clearInterval(t);
    };
  }, [load]);

  const locate = () => {
    if (!('geolocation' in navigator)) return setError('เบราว์เซอร์นี้ไม่รองรับการหาตำแหน่ง');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLocating(false);
        setMe(p);
        setOrigin(p);
        setFocus({ point: p, zoom: 15 });
      },
      () => {
        setLocating(false);
        setError('หาตำแหน่งไม่ได้ ลองเลื่อนแผนที่ไปยังบริเวณที่ต้องการแทน');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const select = (id: string) => {
    setActive(id);
    cards.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const toggle = (k: keyof Filters) => setFilters((f) => ({ ...f, [k]: !f[k] }));
  const moved = metres(center, origin) > MOVE_THRESHOLD_M;

  return (
    <div className="explore">
      <section className="panel" aria-label="ผลการค้นหา">
        <div className="searchbar">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(text.trim());
            }}
          >
            <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="ค้นหาชื่อลานจอด ห้าง หรือย่าน" aria-label="ค้นหา" maxLength={100} />
            <button className="btn" type="submit">ค้นหา</button>
          </form>
          <div className="filters">
            <button type="button" className="toggle" onClick={locate} disabled={locating}>
              {locating ? 'กำลังหาตำแหน่ง…' : '◎ ใกล้ฉัน'}
            </button>
            <button type="button" className="toggle" aria-pressed={filters.availableOnly} onClick={() => toggle('availableOnly')}>มีที่ว่าง</button>
            <button type="button" className="toggle" aria-pressed={filters.openOnly} onClick={() => toggle('openOnly')}>เปิดอยู่</button>
            <button type="button" className="toggle" aria-pressed={filters.evOnly} onClick={() => toggle('evOnly')}>ชาร์จ EV</button>
          </div>
        </div>
        <div className="results" aria-live="polite">
          {error && <p className="status" role="alert">{error}</p>}
          {sites === null && !error && <p className="status">กำลังโหลด…</p>}
          {sites?.length === 0 && (
            <p className="status">ไม่พบลานจอดในบริเวณนี้{q ? ` ที่ตรงกับ “${q}”` : ''} · ลองเลื่อนแผนที่หรือเอาตัวกรองออก</p>
          )}
          {sites?.map((s) => {
            const op = OPERATING[s.operatingState];
            return (
              <Link
                key={s.id}
                href={`/sites/${s.id}`}
                className={`site${s.id === active ? ' active' : ''}`}
                ref={(n) => {
                  if (n) cards.current.set(s.id, n);
                  else cards.current.delete(s.id);
                }}
                onMouseEnter={() => setActive(s.id)}
                onFocus={() => setActive(s.id)}
              >
                <h3>{s.name}</h3>
                <div className="meta">
                  <span className={`chip ${TONE[s.availability.state]}`}>{availabilityHeadline(s.availability)}</span>
                  {s.rateLabel && <span>{s.rateLabel}</span>}
                  {distance(s.distanceMeters) && <span>{distance(s.distanceMeters)}</span>}
                  <span className={`chip ${op.tone}`}>{op.text}</span>
                </div>
                {s.address && <div className="meta">{s.address}</div>}
              </Link>
            );
          })}
        </div>
      </section>
      <div className="mapwrap">
        <ExploreMap sites={sites ?? []} active={active} me={me} focus={focus} onMove={setCenter} onSelect={select} />
        {moved && (
          <button type="button" className="btn small here" onClick={() => setOrigin(center)}>
            ค้นหาบริเวณนี้
          </button>
        )}
      </div>
    </div>
  );
}

/** Equirectangular distance; fine for "did the map move" checks. */
function metres(a: Point, b: Point): number {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  const y = (b.lat - a.lat) * k;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}
