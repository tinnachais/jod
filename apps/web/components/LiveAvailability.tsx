'use client';

import { useEffect, useState } from 'react';
import { fetchAvailability, type Availability } from '@/lib/api';
import { TONE, availabilityHeadline, sourceLine } from '@/lib/format';

const REFRESH_MS = 30_000;

/** Site-level availability, refreshed while the page is visible. Starts from the server-rendered value. */
export default function LiveAvailability({ siteId, initial }: { siteId: string; initial: Availability }) {
  const [a, setA] = useState(initial);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const ac = new AbortController();
    const tick = () => {
      setNow(Date.now());
      if (document.visibilityState !== 'visible') return;
      fetchAvailability(siteId, ac.signal).then(setA).catch(() => {
        /* keep the last value; its freshness line shows its age */
      });
    };
    const t = setInterval(tick, REFRESH_MS);
    return () => {
      ac.abort();
      clearInterval(t);
    };
  }, [siteId]);

  const line = sourceLine(a, now);
  return (
    <div className={`live ${TONE[a.state]}`} aria-live="polite">
      <strong>{availabilityHeadline(a)}</strong>
      {a.capacity != null && <span>จากทั้งหมด {a.capacity.toLocaleString('th-TH')} คัน</span>}
      {a.coverage === 'PARTIAL' && <span className="small">มีข้อมูลบางโซนเท่านั้น</span>}
      {line && <span className="small">{line}</span>}
    </div>
  );
}
