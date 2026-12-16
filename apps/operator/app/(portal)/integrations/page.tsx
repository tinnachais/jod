'use client';

import { useCallback, useEffect, useState } from 'react';
import { useMe } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import MappingTable from '@/components/MappingTable';
import { Integration, integrationStatus, KIND } from '@/lib/integrations';
import type { SiteRow } from '@/lib/types';

export default function IntegrationsPage() {
  const me = useMe();
  const [items, setItems] = useState<Integration[] | null>(null);
  const [sites, setSites] = useState<SiteRow[]>([]);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const manageOrgs = (me?.memberships ?? []).filter((m) => ['owner', 'org_admin', 'integration_engineer'].includes(m.role) && m.orgKind === 'operator' && m.orgStatus === 'verified');

  const load = useCallback(async () => {
    const [i, s] = await Promise.all([api<{ items: Integration[] }>('/operator/integrations'), api<{ items: SiteRow[] }>('/operator/sites')]);
    setItems(i.items);
    setSites(s.items);
  }, []);
  useEffect(() => { load().catch((e) => setMsg({ tone: 'red', text: e.message })); }, [load]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await fn();
      await load();
      setMsg({ tone: 'green', text: ok });
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'ทำรายการไม่สำเร็จ' });
    }
  }

  return (
    <>
      <h1>การเชื่อมข้อมูลที่ว่าง</h1>
      <p className="sub">ระบบลานจอดส่งจำนวนที่ว่างเข้ามาที่ JOD · ทีม JOD ต้องตรวจสอบและออกกุญแจก่อนเปิดใช้ และเป็นผู้กำหนดว่าแหล่งใดเป็น “แหล่งหลัก” ที่แสดงในแอป</p>
      {msg && <div className={`banner ${msg.tone}`} role="status">{msg.text}</div>}
      {manageOrgs.length > 0 && <NewIntegration orgs={manageOrgs} onCreate={(b) => act(() => api('/operator/integrations', { method: 'POST', body: b }), 'ลงทะเบียนแล้ว รอ JOD ตรวจสอบ')} />}
      {items === null ? <p className="muted">กำลังโหลด…</p> : items.length === 0 ? <div className="card muted">ยังไม่มีการเชื่อมข้อมูล</div> : items.map((i) => {
        const st = integrationStatus(i);
        return (
          <section key={i.id} className="card" style={{ marginBottom: 16 }}>
            <div className="row">
              <strong style={{ fontSize: 17 }}>{i.name}</strong>
              <span className="chip grey">{KIND[i.kind] ?? i.kind}</span>
              <span className={`chip ${st.tone}`}>{st.text}</span>
              <span className="spacer" />
              <span className="muted small">
                {i.lastReceivedAt ? `ข้อมูลล่าสุด ${new Date(i.lastReceivedAt).toLocaleString('th-TH')} · ${i.eventsLastHour} ครั้ง/ชม.` : 'ยังไม่มีข้อมูลเข้า'}
              </span>
            </div>
            <MappingTable mappings={i.mappings} />
            {i.canManage && <NewMapping sites={sites.filter((s) => s.orgId === i.orgId)} onCreate={(b) => act(() => api(`/operator/integrations/${i.id}/mappings`, { method: 'POST', body: b }), 'เสนอการจับคู่แล้ว รอ JOD อนุมัติเป็นแหล่งหลัก')} />}
          </section>
        );
      })}
    </>
  );
}

function NewIntegration({ orgs, onCreate }: { orgs: { orgId: string; orgName: string }[]; onCreate: (b: object) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('pss_go');
  const [orgId, setOrgId] = useState(orgs[0]!.orgId);
  if (!open) return <button className="btn" style={{ marginBottom: 16 }} onClick={() => setOpen(true)}>+ ลงทะเบียนระบบส่งข้อมูล</button>;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="grid">
        {orgs.length > 1 && <label className="f">องค์กร<select value={orgId} onChange={(e) => setOrgId(e.target.value)}>{orgs.map((o) => <option key={o.orgId} value={o.orgId}>{o.orgName}</option>)}</select></label>}
        <label className="f">ชื่อ<input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น PSS GO อาคาร A" /></label>
        <label className="f">ระบบ<select value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={!name.trim()} onClick={() => { onCreate({ orgId, name, kind }); setOpen(false); setName(''); }}>ลงทะเบียน</button>
        <button className="btn secondary" onClick={() => setOpen(false)}>ยกเลิก</button>
      </div>
    </div>
  );
}

function NewMapping({ sites, onCreate }: { sites: SiteRow[]; onCreate: (b: object) => void }) {
  const [open, setOpen] = useState(false);
  const [stream, setStream] = useState('');
  const [siteId, setSiteId] = useState(sites[0]?.id ?? '');
  const [ttl, setTtl] = useState(120);
  if (!open) return <button className="btn small secondary" style={{ marginTop: 12 }} onClick={() => setOpen(true)}>+ จับคู่ stream กับลาน</button>;
  return (
    <div className="list-item" style={{ marginTop: 12 }}>
      <div className="grid">
        <label className="f">Stream ID (จากระบบต้นทาง)<input value={stream} onChange={(e) => setStream(e.target.value)} placeholder="site-001:all" /></label>
        <label className="f">ลานจอด<select value={siteId} onChange={(e) => setSiteId(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.nameTh}</option>)}</select></label>
        <label className="f">อายุข้อมูล (วินาที)<input type="number" min={30} max={86400} value={ttl} onChange={(e) => setTtl(Number(e.target.value))} /></label>
      </div>
      <p className="muted small">ถ้าไม่มีข้อมูลใหม่ภายในเวลานี้ แอปจะแสดง “ไม่ทราบ” แทนตัวเลขเก่า · การจับคู่รายโซนทำได้หลังจากโซนถูกเผยแพร่</p>
      <div className="row">
        <button className="btn small" disabled={!stream.trim() || !siteId} onClick={() => { onCreate({ externalStreamId: stream.trim(), siteId, freshnessSeconds: ttl }); setOpen(false); setStream(''); }}>เสนอการจับคู่</button>
        <button className="btn small secondary" onClick={() => setOpen(false)}>ยกเลิก</button>
      </div>
    </div>
  );
}
