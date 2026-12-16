'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import SiteEditor from '@/components/SiteEditor';
import { api, ApiError } from '@/lib/api';
import { problemTh } from '@/lib/labels';
import type { Draft, DraftState } from '@/lib/types';

export default function SitePage() {
  const { id } = useParams<{ id: string }>();
  const [st, setSt] = useState<DraftState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: string; text: string; problems?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const s = await api<DraftState>(`/operator/sites/${id}/draft`);
    setSt(s);
    setDraft(s.draft);
    setDirty(false);
  }, [id]);

  useEffect(() => {
    load().catch((e) => setMsg({ tone: 'red', text: e.status === 404 ? 'ไม่พบลานจอดนี้ หรือคุณไม่มีสิทธิ์เข้าถึง' : e.message }));
  }, [load]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await load();
      setMsg({ tone: 'green', text: ok });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') {
        setMsg({ tone: 'red', text: 'มีคนอื่นแก้ไขลานนี้ไปแล้ว กรุณาโหลดใหม่แล้วแก้อีกครั้ง (การแก้ของคุณยังไม่ถูกบันทึก)' });
      } else if (e instanceof ApiError) {
        setMsg({ tone: 'red', text: e.message, problems: e.details?.problems?.map(problemTh) });
      } else setMsg({ tone: 'red', text: 'ทำรายการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  }

  if (!st || !draft) return msg ? <div className={`banner ${msg.tone}`}>{msg.text}</div> : <p className="muted">กำลังโหลด…</p>;
  const editable = st.canEdit && (st.state === 'draft' || st.state === 'published' || st.state === 'rejected');
  const save = () => run(() => api(`/operator/sites/${id}/draft`, { method: 'PUT', body: { ...draft, baseVersion: st.version } }), 'บันทึกร่างแล้ว');
  const submit = () => run(async () => {
    if (dirty) await api(`/operator/sites/${id}/draft`, { method: 'PUT', body: { ...draft, baseVersion: st.version } });
    await api(`/operator/sites/${id}/submit`, { method: 'POST', body: {} });
  }, 'ส่งให้ JOD ตรวจแล้ว ระหว่างรอตรวจจะแก้ไขไม่ได้');

  return (
    <>
      <div className="row">
        <div>
          <h1>{draft.nameTh || 'ลานจอด'}</h1>
          <p className="sub">
            {st.publicVersion > 0 ? `เผยแพร่อยู่ v${st.publicVersion}` : 'ยังไม่เผยแพร่'} · กำลังแก้ v{st.state === 'draft' || st.state === 'submitted' ? st.version : st.version + 1}
          </p>
        </div>
        <span className="spacer" />
        {st.publicVersion > 0 && <a className="btn small secondary" href={`${process.env.NEXT_PUBLIC_JOD_API ?? 'http://localhost:3000/v1'}/sites/${id}`} target="_blank" rel="noreferrer">ดูข้อมูลที่เผยแพร่ ↗</a>}
      </div>

      {st.state === 'submitted' && <div className="banner amber">รอทีม JOD ตรวจ · ข้อมูลในแอปยังเป็นเวอร์ชันเดิมจนกว่าจะอนุมัติ</div>}
      {st.lastRejection && <div className="banner red"><strong>ถูกตีกลับ:</strong> {st.lastRejection}<div className="small">แก้ไขแล้วส่งตรวจใหม่ได้</div></div>}
      {!st.canEdit && <div className="banner grey">คุณดูข้อมูลได้ แต่ไม่มีสิทธิ์แก้ไขลานนี้</div>}
      {msg && (
        <div className={`banner ${msg.tone}`} role={msg.tone === 'red' ? 'alert' : 'status'}>
          {msg.text}
          {msg.problems && <ul style={{ margin: '6px 0 0' }}>{msg.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        </div>
      )}

      <SiteEditor value={draft} onChange={(d) => { setDraft(d); setDirty(true); }} readOnly={!editable} />

      <div className="row" style={{ marginTop: 24, position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '12px 0' }}>
        {editable && <button className="btn secondary" disabled={busy || !dirty} onClick={save}>บันทึกร่าง</button>}
        {editable && <button className="btn" disabled={busy || (!dirty && st.state !== 'draft')} onClick={submit}>ส่งให้ JOD ตรวจ</button>}
        {st.state === 'submitted' && st.canEdit && (
          <button className="btn secondary" disabled={busy} onClick={() => run(() => api(`/operator/sites/${id}/withdraw`, { method: 'POST' }), 'ถอนกลับเป็นร่างแล้ว')}>
            ถอนกลับมาแก้
          </button>
        )}
        {dirty && <span className="muted small">มีการแก้ไขที่ยังไม่บันทึก</span>}
      </div>
    </>
  );
}
