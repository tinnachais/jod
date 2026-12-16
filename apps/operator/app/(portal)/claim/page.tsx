'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';

interface Claim { id: string; status: string; rejectionReason: string | null; orgName: string; createdAt: string }
const STATUS: Record<string, [string, string]> = { pending: ['รอตรวจ', 'amber'], approved: ['อนุมัติแล้ว', 'green'], rejected: ['ไม่อนุมัติ', 'red'] };

export default function ClaimPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [org, setOrg] = useState('');
  const [evidence, setEvidence] = useState('');
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const load = useCallback(() => api<{ items: Claim[] }>('/operator/claims').then((r) => setClaims(r.items)), []);
  useEffect(() => { load().catch(() => undefined); }, [load]);

  async function send() {
    setMsg(null);
    try {
      await api('/operator/claims', { method: 'POST', body: { organizationName: org, evidenceNote: evidence } });
      setOrg('');
      setEvidence('');
      await load();
      setMsg({ tone: 'green', text: 'ส่งคำขอแล้ว ทีม JOD จะตรวจสอบเอกสารและแจ้งผล' });
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'ส่งไม่สำเร็จ' });
    }
  }

  return (
    <>
      <h1>ยืนยันองค์กรผู้ให้บริการลานจอด</h1>
      <p className="sub">ต้องได้รับการยืนยันก่อนจึงจะเพิ่มหรือแก้ไขลานจอดได้ · ระหว่างรอตรวจจะยังไม่มีสิทธิ์ใด ๆ</p>
      {msg && <div className={`banner ${msg.tone}`} role="status">{msg.text}</div>}
      <div className="card" style={{ maxWidth: 640 }}>
        <label className="f">ชื่อองค์กร / บริษัท<input value={org} onChange={(e) => setOrg(e.target.value)} /></label>
        <label className="f" style={{ marginTop: 12 }}>
          หลักฐาน (เลขทะเบียนนิติบุคคล ผู้ติดต่อ และความเกี่ยวข้องกับลานจอด)
          <textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} />
        </label>
        <p className="muted small">การแนบไฟล์เอกสารจะเปิดใช้เมื่อระบบตรวจไฟล์ปลอดภัยพร้อม</p>
        <button className="btn" disabled={!org.trim() || !evidence.trim()} onClick={send}>ส่งคำขอ</button>
      </div>
      {claims.length > 0 && (
        <>
          <h2>คำขอของฉัน</h2>
          <table>
            <thead><tr><th>องค์กร</th><th>สถานะ</th><th>วันที่</th></tr></thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id}>
                  <td>{c.orgName}</td>
                  <td><span className={`chip ${STATUS[c.status]?.[1]}`}>{STATUS[c.status]?.[0]}</span>{c.rejectionReason && <div className="small">{c.rejectionReason}</div>}</td>
                  <td className="small">{new Date(c.createdAt).toLocaleString('th-TH')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
