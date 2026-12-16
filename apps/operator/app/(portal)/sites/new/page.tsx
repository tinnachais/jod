'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import SiteEditor from '@/components/SiteEditor';
import { useMe } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { emptyDraft } from '@/lib/types';

export default function NewSitePage() {
  const me = useMe();
  const router = useRouter();
  const orgs = (me?.memberships ?? []).filter((m) => ['owner', 'org_admin'].includes(m.role) && m.orgKind === 'operator' && m.orgStatus === 'verified');
  const [orgId, setOrgId] = useState(orgs[0]?.orgId ?? '');
  const [draft, setDraft] = useState(emptyDraft());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ id: string }>('/operator/sites', { method: 'POST', body: { orgId, draft } });
      router.replace(`/sites/${r.id}`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'บันทึกไม่สำเร็จ');
      setBusy(false);
    }
  }

  if (orgs.length === 0) return <div className="banner amber">บัญชีนี้ไม่มีสิทธิ์เพิ่มลานจอด ต้องเป็นเจ้าของหรือผู้ดูแลองค์กรที่ยืนยันแล้ว</div>;
  return (
    <>
      <h1>เพิ่มลานจอด</h1>
      <p className="sub">บันทึกเป็นร่างก่อน เติมข้อมูลให้ครบแล้วค่อยส่งให้ JOD ตรวจ</p>
      {orgs.length > 1 && (
        <label className="f" style={{ maxWidth: 360, marginBottom: 12 }}>
          องค์กร
          <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
            {orgs.map((o) => <option key={o.orgId} value={o.orgId}>{o.orgName}</option>)}
          </select>
        </label>
      )}
      {err && <div className="banner red" role="alert">{err}</div>}
      <SiteEditor value={draft} onChange={setDraft} readOnly={false} />
      <div className="row" style={{ marginTop: 24 }}>
        <button className="btn" disabled={busy || !draft.nameTh.trim()} onClick={create}>บันทึกร่าง</button>
      </div>
    </>
  );
}
