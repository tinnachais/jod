'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMe } from '@/components/Shell';
import { api } from '@/lib/api';
import { siteStatus } from '@/lib/labels';
import type { SiteRow } from '@/lib/types';

export default function SitesPage() {
  const me = useMe();
  const [rows, setRows] = useState<SiteRow[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<{ items: SiteRow[] }>('/operator/sites').then((r) => setRows(r.items)).catch((e) => setErr(e.message));
  }, []);

  const canCreate = me?.memberships.some((m) => ['owner', 'org_admin'].includes(m.role) && m.orgKind === 'operator' && m.orgStatus === 'verified');
  const shown = (rows ?? []).filter((r) => !q || r.nameTh.includes(q) || r.slug.includes(q.toLowerCase()));

  return (
    <>
      <div className="row">
        <div>
          <h1>ลานจอด</h1>
          <p className="sub">การแก้ไขจะยังไม่ขึ้นในแอปจนกว่าทีม JOD จะตรวจและอนุมัติ</p>
        </div>
        <span className="spacer" />
        {canCreate && <Link className="btn" href="/sites/new">+ เพิ่มลานจอด</Link>}
      </div>
      {err && <div className="banner red">{err}</div>}
      <div className="row" style={{ marginBottom: 12 }}>
        <input aria-label="ค้นหาลาน" placeholder="ค้นหาชื่อลาน" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 280 }} />
      </div>
      {rows === null ? (
        <p className="muted">กำลังโหลด…</p>
      ) : shown.length === 0 ? (
        <div className="card muted">ยังไม่มีลานจอดในสิทธิ์ของคุณ</div>
      ) : (
        <table>
          <thead>
            <tr><th>ชื่อลาน</th><th>องค์กร</th><th>สถานะ</th><th>เวอร์ชันที่เผยแพร่</th><th>อัปเดต</th><th /></tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const st = siteStatus(r);
              return (
                <tr key={r.id}>
                  <td><strong>{r.nameTh}</strong><div className="muted small">{r.slug}</div></td>
                  <td>{r.orgName}</td>
                  <td>
                    <span className={`chip ${st.tone}`}>{st.text}</span>
                    {r.lastRejection && <div className="small" style={{ color: 'var(--red)', marginTop: 4 }}>{r.lastRejection}</div>}
                  </td>
                  <td>{r.publicVersion > 0 ? `v${r.publicVersion}` : '—'}</td>
                  <td className="small muted">{new Date(r.updatedAt).toLocaleString('th-TH')}</td>
                  <td><Link className="btn small secondary" href={`/sites/${r.id}`}>{r.canEdit ? 'แก้ไข' : 'ดู'}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
