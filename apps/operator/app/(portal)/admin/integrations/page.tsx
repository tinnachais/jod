'use client';

import { useCallback, useEffect, useState } from 'react';
import MappingTable from '@/components/MappingTable';
import { useMe } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { Integration, integrationStatus, KIND } from '@/lib/integrations';

export default function AdminIntegrations() {
  const me = useMe();
  const [items, setItems] = useState<Integration[] | null>(null);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const load = useCallback(() => api<{ items: Integration[] }>('/admin/integrations').then((r) => setItems(r.items)), []);
  useEffect(() => { if (me?.capabilities.platformOps) load().catch((e) => setMsg({ tone: 'red', text: e.message })); }, [load, me]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await fn();
      await load();
      setMsg({ tone: 'green', text: ok });
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'ไม่สำเร็จ' });
    }
  }
  const ask = (q: string) => {
    const r = prompt(q);
    return r && r.trim() ? r.trim() : null;
  };

  if (!me?.capabilities.platformOps) return <div className="banner grey">หน้านี้สำหรับฝ่ายปฏิบัติการของ JOD</div>;
  return (
    <>
      <h1>แหล่งข้อมูลทั้งหมด</h1>
      <p className="sub">เปิดใช้หลังตรวจสิทธิ์ข้อมูลและผลทดสอบแล้วเท่านั้น · ทุกการเปลี่ยนแปลงต้องระบุเหตุผลและถูกบันทึก</p>
      {msg && <div className={`banner ${msg.tone}`} role="status">{msg.text}</div>}
      {items === null ? <p className="muted">กำลังโหลด…</p> : items.length === 0 ? <div className="card muted">ไม่มีรายการ (แสดงเฉพาะองค์กรที่คุณเห็น)</div> : items.map((i) => {
        const st = integrationStatus(i);
        return (
          <section key={i.id} className="card" style={{ marginBottom: 16 }}>
            <div className="row">
              <strong>{i.name}</strong><span className="chip grey">{KIND[i.kind] ?? i.kind}</span><span className={`chip ${st.tone}`}>{st.text}</span>
              <span className="spacer" />
              {i.enabled ? (
                <button className="btn small danger" onClick={() => { const reason = ask('เหตุผลที่ปิด'); if (reason) act(() => api(`/admin/integrations/${i.id}/enable`, { method: 'POST', body: { enabled: false, reason } }), 'ปิดแล้ว ข้อมูลจากแหล่งนี้จะไม่แสดงในแอป'); }}>ปิดใช้งาน</button>
              ) : (
                <button className="btn small" onClick={() => {
                  const credentialRef = i.hasCredential ? null : ask('อ้างอิงกุญแจใน vault (เช่น vault:jod/pss/site-a)');
                  if (!i.hasCredential && !credentialRef) return;
                  const reason = ask('เหตุผล / หลักฐานการตรวจสอบ');
                  if (reason) act(() => api(`/admin/integrations/${i.id}/enable`, { method: 'POST', body: { enabled: true, credentialRef, reason } }), 'เปิดใช้งานแล้ว');
                }}>เปิดใช้งาน</button>
              )}
            </div>
            <MappingTable mappings={i.mappings} actions={(m) => (
              <button className="btn small secondary" onClick={() => {
                const reason = ask(m.authoritative ? 'เหตุผลที่ยกเลิกแหล่งหลัก' : 'เหตุผลที่อนุมัติเป็นแหล่งหลัก (ผลทดสอบ/การลงนาม)');
                if (reason) act(() => api(`/admin/mappings/${m.id}/authority`, { method: 'POST', body: { authoritative: !m.authoritative, reason } }), 'บันทึกแล้ว');
              }}>{m.authoritative ? 'ยกเลิกแหล่งหลัก' : 'ตั้งเป็นแหล่งหลัก'}</button>
            )} />
          </section>
        );
      })}
    </>
  );
}
