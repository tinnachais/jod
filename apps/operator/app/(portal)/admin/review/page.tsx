'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useMe } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';

interface VersionItem { id: string; version: number; siteId: string; siteName: string; isNewSite: boolean; orgName: string; orgVerified: boolean; submittedBy: string; submittedAt: string }
interface ClaimItem { id: string; orgName: string; siteName: string | null; evidenceNote: string; requestedBy: string; createdAt: string }

export default function ReviewQueue() {
  const me = useMe();
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);

  const load = useCallback(async () => {
    const [v, c] = await Promise.all([
      api<{ items: VersionItem[] }>('/admin/moderation?type=site_versions'),
      api<{ items: ClaimItem[] }>('/admin/moderation?type=claims'),
    ]);
    setVersions(v.items);
    setClaims(c.items);
  }, []);
  useEffect(() => { if (me?.capabilities.moderator) load().catch((e) => setMsg({ tone: 'red', text: e.message })); }, [load, me]);

  async function decideClaim(id: string, decision: 'approve' | 'reject') {
    const reason = decision === 'reject' ? prompt('เหตุผลที่ไม่อนุมัติ (ผู้ขอจะเห็นข้อความนี้)') : null;
    if (decision === 'reject' && !reason?.trim()) return;
    try {
      await api(`/admin/claims/${id}/decision`, { method: 'POST', body: { decision, reason } });
      await load();
      setMsg({ tone: 'green', text: decision === 'approve' ? 'อนุมัติองค์กรแล้ว ผู้ขอเป็นเจ้าขององค์กร' : 'ไม่อนุมัติแล้ว' });
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'ไม่สำเร็จ' });
    }
  }

  if (!me?.capabilities.moderator) return <div className="banner grey">หน้านี้สำหรับผู้ตรวจข้อมูลของ JOD</div>;
  return (
    <>
      <h1>คิวตรวจข้อมูล</h1>
      <p className="sub">ตรวจที่อยู่ ตำแหน่งทางเข้า สิทธิ์ข้อมูล และเงื่อนไขค่าบริการก่อนเผยแพร่</p>
      {msg && <div className={`banner ${msg.tone}`} role="status">{msg.text}</div>}
      <h2>ลานจอดรอตรวจ ({versions?.length ?? 0})</h2>
      {versions === null ? <p className="muted">กำลังโหลด…</p> : versions.length === 0 ? <div className="card muted">ไม่มีรายการรอตรวจ</div> : (
        <table>
          <thead><tr><th>ลาน</th><th>องค์กร</th><th>ประเภท</th><th>ส่งโดย</th><th>ส่งเมื่อ</th><th /></tr></thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id}>
                <td><strong>{v.siteName}</strong> <span className="muted small">v{v.version}</span></td>
                <td>{v.orgName} {!v.orgVerified && <span className="chip red">องค์กรยังไม่ยืนยัน</span>}</td>
                <td><span className={`chip ${v.isNewSite ? 'amber' : 'grey'}`}>{v.isNewSite ? 'ลานใหม่' : 'แก้ไข'}</span></td>
                <td>{v.submittedBy}</td>
                <td className="small">{new Date(v.submittedAt).toLocaleString('th-TH')}</td>
                <td><Link className="btn small" href={`/admin/review/${v.id}`}>ตรวจ</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2>คำขอยืนยันองค์กร ({claims.length})</h2>
      {claims.length === 0 ? <div className="card muted">ไม่มีคำขอ</div> : claims.map((c) => (
        <div key={c.id} className="list-item">
          <div className="row">
            <strong>{c.orgName}</strong>
            <span className="muted small">โดย {c.requestedBy} · {new Date(c.createdAt).toLocaleString('th-TH')}</span>
            <span className="spacer" />
            <button className="btn small" onClick={() => decideClaim(c.id, 'approve')}>อนุมัติ</button>
            <button className="btn small danger" onClick={() => decideClaim(c.id, 'reject')}>ไม่อนุมัติ</button>
          </div>
          <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{c.evidenceNote}</p>
        </div>
      ))}
    </>
  );
}
