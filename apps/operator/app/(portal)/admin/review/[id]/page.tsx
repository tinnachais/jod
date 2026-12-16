'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { AMENITY, baht, problemTh, DIRECTION, SITE_TYPE, TRI, UNIT, VEHICLE, WEEKDAY } from '@/lib/labels';
import type { Draft } from '@/lib/types';

interface Review { id: string; siteId: string; version: number; state: string; orgName: string; orgVerified: boolean; draft: Draft; live: Draft | null; publicVersion: number; problems: string[] }

function rows(d: Draft | null): [string, string][] {
  if (!d) return [];
  const tri = (o: Record<string, string>, labels: Record<string, string>) =>
    Object.entries(o).filter(([, v]) => v !== 'unknown').map(([k, v]) => `${labels[k] ?? k}: ${TRI[v]}`).join('\n') || '—';
  return [
    ['ชื่อ (ไทย)', d.nameTh],
    ['ชื่อ (อังกฤษ)', d.nameEn ?? '—'],
    ['ที่อยู่', [d.addressTh, d.district, d.province].filter(Boolean).join(' ') || '—'],
    ['ประเภท', SITE_TYPE[d.siteType] ?? d.siteType],
    ['ตำแหน่งหมุด', `${d.point.lat}, ${d.point.lng}`],
    ['ชื่อเรียกอื่น', d.aliases.join(', ') || '—'],
    ['สิ่งอำนวยความสะดวก', tri(d.amenities, AMENITY)],
    ['รถที่รับ', tri(d.vehicleRules, VEHICLE)],
    ['ทางเข้า', d.entrances.map((e) => `${e.nameTh} · ${DIRECTION[e.direction]} · ${e.point.lat}, ${e.point.lng}${e.clearanceCm ? ` · สูง ${e.clearanceCm} ซม.` : ''}`).join('\n') || '—'],
    ['การนับที่ว่าง', d.aggregateMode === 'zones' ? 'รวมจากโซน' : 'ยอดรวมทั้งลาน'],
    ['โซน', d.zones.map((z) => `${z.nameTh}${z.countable ? ' (นับ)' : ''}${z.nominalCapacity != null ? ` · ${z.nominalCapacity} ช่อง` : ''}`).join('\n') || '—'],
    ['ค่าบริการ', d.rates.map((r) => `${VEHICLE[r.vehicleType] ?? r.vehicleType} · ${r.labelTh} · ${baht(r.baseAmountSatang)} ${UNIT[r.unit]}${r.conditionsTh ? `\n  เงื่อนไข: ${r.conditionsTh}` : ''}`).join('\n') || '—'],
    ['เวลาเปิด', WEEKDAY.map((w, i) => { const h = d.hours.find((x) => x.weekday === i); return `${w}: ${!h ? 'ปิด' : h.is24h ? '24 ชม.' : `${h.opens}–${h.closes}`}`; }).join('\n')],
  ];
}

export default function ReviewDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [r, setR] = useState<Review | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<Review>(`/admin/site-versions/${id}`).then(setR).catch((e) => setErr(e.message)); }, [id]);

  async function decide(decision: 'approve' | 'reject') {
    setBusy(true);
    setErr(null);
    try {
      await api(`/admin/site-versions/${id}/decision`, { method: 'POST', body: { decision, reason: reason || null } });
      router.push('/admin/review');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'ไม่สำเร็จ');
      setBusy(false);
    }
  }

  if (!r) return err ? <div className="banner red">{err}</div> : <p className="muted">กำลังโหลด…</p>;
  const draftRows = rows(r.draft);
  const liveRows = new Map(rows(r.live));
  const mapUrl = `https://www.openstreetmap.org/?mlat=${r.draft.point.lat}&mlon=${r.draft.point.lng}#map=18/${r.draft.point.lat}/${r.draft.point.lng}`;
  return (
    <>
      <h1>{r.draft.nameTh} <span className="muted" style={{ fontSize: 18 }}>v{r.version}</span></h1>
      <p className="sub">{r.orgName} · {r.live ? `เทียบกับที่เผยแพร่อยู่ v${r.publicVersion}` : 'ลานใหม่ ยังไม่เคยเผยแพร่'} · <a href={mapUrl} target="_blank" rel="noreferrer">ดูตำแหน่งบนแผนที่ ↗</a></p>
      {!r.orgVerified && <div className="banner red">องค์กรนี้ยังไม่ได้รับการยืนยัน จึงอนุมัติไม่ได้</div>}
      {r.problems.length > 0 && <div className="banner amber">ข้อมูลยังไม่ครบ: {r.problems.map(problemTh).join(' · ')}</div>}
      {r.state !== 'submitted' && <div className="banner grey">เวอร์ชันนี้สถานะ {r.state} แล้ว</div>}
      {err && <div className="banner red" role="alert">{err}</div>}

      <div className="diff" role="table" aria-label="เปรียบเทียบข้อมูล">
        <div className="h">หัวข้อ</div><div className="h">ที่เผยแพร่อยู่</div><div className="h">ที่ส่งมาตรวจ</div>
        {draftRows.map(([k, v]) => {
          const before = liveRows.get(k);
          const changed = r.live !== null && before !== v;
          return [
            <div key={`${k}k`} className="h">{k}</div>,
            <div key={`${k}b`} className={changed ? 'changed' : ''}>{r.live ? before : '—'}</div>,
            <div key={`${k}a`} className={changed ? 'changed' : ''}>{v}</div>,
          ];
        })}
      </div>

      {r.state === 'submitted' && (
        <div className="card" style={{ marginTop: 20 }}>
          <label className="f">
            เหตุผล / หมายเหตุ (จำเป็นเมื่อตีกลับ · เจ้าของลานจะเห็นข้อความนี้)
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={busy || !r.orgVerified || r.problems.length > 0} onClick={() => decide('approve')}>อนุมัติและเผยแพร่</button>
            <button className="btn danger" disabled={busy || !reason.trim()} onClick={() => decide('reject')}>ตีกลับ</button>
          </div>
        </div>
      )}
    </>
  );
}
