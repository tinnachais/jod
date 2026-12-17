'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useMe } from '@/components/Shell';
import { api, ApiError, BASE } from '@/lib/api';
import { ROLE } from '@/lib/labels';
import type { SiteRow } from '@/lib/types';

interface Member { id: string; userId: string; displayName: string | null; role: string; siteIds: string[]; since: string; isSelf: boolean; canChange: boolean }
interface Invitation { id: string; role: string; siteIds: string[]; label: string | null; createdAt: string; expiresAt: string }
interface Team { org: { id: string; name: string }; canManagePrivileged: boolean; assignableRoles: string[]; members: Member[]; invitations: Invitation[] }

const SITE_SCOPED = ['site_manager', 'integration_engineer'];
const ROLE_HELP: Record<string, string> = {
  owner: 'ทำได้ทุกอย่าง รวมถึงจัดการเจ้าของและผู้ดูแลคนอื่น',
  org_admin: 'แก้ทุกลานและจัดการทีม ยกเว้นเจ้าของ/ผู้ดูแล',
  site_manager: 'แก้ข้อมูลได้เฉพาะลานที่มอบหมาย',
  integration_engineer: 'จัดการการเชื่อมข้อมูล ดูลานที่มอบหมาย',
  analyst: 'ดูข้อมูลภาพรวมขององค์กรอย่างเดียว',
};
const date = (s: string) => new Date(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

/** O08 team: members, role/site assignment, revoke, invitation links. */
export default function TeamPage() {
  const me = useMe();
  const orgs = useMemo(
    () => [...new Map((me?.memberships ?? [])
      .filter((m) => ['owner', 'org_admin'].includes(m.role) && m.orgKind === 'operator' && m.orgStatus === 'verified')
      .map((m) => [m.orgId, m.orgName])).entries()],
    [me],
  );
  const [orgId, setOrgId] = useState<string | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [sites, setSites] = useState<SiteRow[]>([]);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const org = orgId ?? orgs[0]?.[0] ?? null;

  const load = useCallback(async () => {
    if (!org) return;
    const [t, s] = await Promise.all([
      api<Team>(`/operator/orgs/${org}/team`),
      api<{ items: SiteRow[] }>(`/operator/sites?orgId=${org}`),
    ]);
    setTeam(t);
    setSites(s.items.filter((x) => x.orgId === org));
  }, [org]);

  useEffect(() => {
    load().catch((e) => setMsg({ tone: 'red', text: e.message }));
  }, [load]);

  const siteName = (id: string) => sites.find((s) => s.id === id)?.nameTh ?? 'ลานที่ไม่อยู่ในองค์กรแล้ว';

  async function run(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await fn();
      await load();
      setMsg({ tone: 'green', text: ok });
      return true;
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'ทำรายการไม่สำเร็จ' });
      return false;
    }
  }

  if (!orgs.length) {
    return (
      <>
        <h1>ทีมงาน</h1>
        <div className="banner grey">เฉพาะเจ้าของและผู้ดูแลขององค์กรที่ยืนยันแล้วจึงจัดการทีมได้</div>
      </>
    );
  }

  return (
    <>
      <div className="row">
        <div>
          <h1>ทีมงาน</h1>
          <p className="sub">เชิญคนเข้าองค์กร กำหนดบทบาทและลานที่ดูแล · การเปลี่ยนสิทธิ์มีผลทันทีและถูกบันทึกไว้</p>
        </div>
        <span className="spacer" />
        {orgs.length > 1 && (
          <label className="f" style={{ minWidth: 260 }}>
            องค์กร
            <select value={org ?? ''} onChange={(e) => { setOrgId(e.target.value); setLink(null); setEditing(null); }}>
              {orgs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>

      {msg && <div className={`banner ${msg.tone}`} role="status">{msg.text}</div>}

      {team && (
        <>
          <h2>สมาชิก ({team.members.length})</h2>
          <table>
            <thead>
              <tr><th>ชื่อ</th><th>บทบาท</th><th>ลานที่ดูแล</th><th>เข้าร่วม</th><th /></tr>
            </thead>
            <tbody>
              {team.members.map((m) => (
                <MemberRow key={m.id} m={m} team={team} sites={sites} siteName={siteName} editing={editing === m.id}
                  onEdit={() => setEditing(editing === m.id ? null : m.id)}
                  onSave={async (role, siteIds) => {
                    if (await run(() => api(`/operator/orgs/${team.org.id}/members/${m.id}`, { method: 'PATCH', body: { role, siteIds: SITE_SCOPED.includes(role) ? siteIds : undefined } }), 'บันทึกสิทธิ์แล้ว')) setEditing(null);
                  }}
                  onRevoke={async () => {
                    const reason = window.prompt(`ยกเลิกสิทธิ์ของ ${m.displayName ?? 'สมาชิก'}? (ใส่เหตุผลหรือเว้นว่าง)`);
                    if (reason === null) return;
                    await run(() => api(`/operator/orgs/${team.org.id}/members/${m.id}/revoke`, { method: 'POST', body: { reason: reason || undefined } }), 'ยกเลิกสิทธิ์แล้ว มีผลทันที');
                  }}
                />
              ))}
            </tbody>
          </table>

          <h2 style={{ marginTop: 32 }}>เชิญคนเข้าทีม</h2>
          <InviteForm roles={team.assignableRoles} sites={sites}
            onInvite={async (b) => {
              setLink(null);
              try {
                const r = await api<{ token: string }>(`/operator/orgs/${team.org.id}/invitations`, { method: 'POST', body: b });
                // Token in the URL fragment: browsers never send it to a server or put it in access logs.
                setLink(`${location.origin}${BASE}/invite#${r.token}`);
                setMsg(null);
                await load();
                return true;
              } catch (e) {
                setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : 'สร้างคำเชิญไม่สำเร็จ' });
                return false;
              }
            }} />
          {link && <InviteLink link={link} />}

          {team.invitations.length > 0 && (
            <>
              <h2 style={{ marginTop: 32 }}>คำเชิญที่ยังไม่ได้ใช้ ({team.invitations.length})</h2>
              <table>
                <thead>
                  <tr><th>สำหรับ</th><th>บทบาท</th><th>ลาน</th><th>หมดอายุ</th><th /></tr>
                </thead>
                <tbody>
                  {team.invitations.map((i) => (
                    <tr key={i.id}>
                      <td>{i.label ?? <span className="muted">—</span>}</td>
                      <td><span className="chip grey">{ROLE[i.role] ?? i.role}</span></td>
                      <td className="small">{i.siteIds.length ? i.siteIds.map(siteName).join(', ') : <span className="muted">ทั้งองค์กร</span>}</td>
                      <td className="small">{date(i.expiresAt)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn small secondary" disabled={!team.assignableRoles.includes(i.role)}
                          onClick={() => run(() => api(`/operator/orgs/${team.org.id}/invitations/${i.id}/revoke`, { method: 'POST' }), 'ยกเลิกคำเชิญแล้ว ลิงก์ใช้ไม่ได้อีก')}>
                          ยกเลิกคำเชิญ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </>
  );
}

function MemberRow({ m, team, sites, siteName, editing, onEdit, onSave, onRevoke }: {
  m: Member; team: Team; sites: SiteRow[]; siteName: (id: string) => string; editing: boolean;
  onEdit: () => void; onSave: (role: string, siteIds: string[]) => void; onRevoke: () => void;
}) {
  const [role, setRole] = useState(m.role);
  const [picked, setPicked] = useState<string[]>(m.siteIds);
  useEffect(() => {
    if (editing) { setRole(m.role); setPicked(m.siteIds); }
  }, [editing, m.role, m.siteIds]);
  return (
    <>
      <tr>
        <td>
          <strong>{m.displayName ?? 'ผู้ใช้'}</strong>
          {m.isSelf && <span className="chip grey" style={{ marginLeft: 6 }}>คุณ</span>}
        </td>
        <td><span className={`chip ${m.role === 'owner' ? 'green' : 'grey'}`}>{ROLE[m.role] ?? m.role}</span></td>
        <td className="small">
          {SITE_SCOPED.includes(m.role) ? (m.siteIds.length ? m.siteIds.map(siteName).join(', ') : <span className="muted">ยังไม่มอบหมาย</span>) : <span className="muted">ทุกลาน</span>}
        </td>
        <td className="small">{date(m.since)}</td>
        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          {m.canChange ? (
            <>
              <button className="btn small secondary" onClick={onEdit} aria-expanded={editing}>{editing ? 'ปิด' : 'แก้สิทธิ์'}</button>{' '}
              <button className="btn small danger" onClick={onRevoke}>ยกเลิกสิทธิ์</button>
            </>
          ) : (
            <span className="muted small">{m.isSelf ? 'ให้คนอื่นแก้สิทธิ์ของคุณ' : 'เฉพาะเจ้าของแก้ได้'}</span>
          )}
        </td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={5} style={{ background: '#fbfcfa' }}>
            <RolePicker roles={team.assignableRoles} role={role} onRole={setRole} />
            {SITE_SCOPED.includes(role) && <SitePicker sites={sites} value={picked} onChange={setPicked} required={role === 'site_manager'} />}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn small" disabled={role === 'site_manager' && picked.length === 0} onClick={() => onSave(role, picked)}>บันทึกสิทธิ์</button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function RolePicker({ roles, role, onRole }: { roles: string[]; role: string; onRole: (r: string) => void }) {
  const name = useId();
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 8px' }}>
      <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>บทบาท</legend>
      <div className="grid">
        {roles.map((r) => (
          <label key={r} className="list-item" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', margin: 0, borderColor: role === r ? 'var(--forest)' : undefined }}>
            <input type="radio" name={name} value={r} checked={role === r} onChange={() => onRole(r)} />
            <span><strong>{ROLE[r]}</strong><br /><span className="muted small">{ROLE_HELP[r]}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SitePicker({ sites, value, onChange, required }: { sites: SiteRow[]; value: string[]; onChange: (v: string[]) => void; required: boolean }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '8px 0 0' }}>
      <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>
        ลานที่ดูแล {required ? '(อย่างน้อย 1 ลาน)' : '(ไม่เลือก = ดูแลการเชื่อมข้อมูลทั้งองค์กร)'}
      </legend>
      <div className="row" style={{ gap: 8 }}>
        {sites.map((s) => (
          <label key={s.id} className="chip grey" style={{ cursor: 'pointer', display: 'inline-flex', gap: 6, alignItems: 'center', padding: '6px 12px' }}>
            <input type="checkbox" checked={value.includes(s.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, s.id] : value.filter((x) => x !== s.id))} />
            {s.nameTh}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function InviteForm({ roles, sites, onInvite }: { roles: string[]; sites: SiteRow[]; onInvite: (b: object) => Promise<boolean> }) {
  const [role, setRole] = useState('site_manager');
  const [picked, setPicked] = useState<string[]>([]);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const scoped = SITE_SCOPED.includes(role);
  return (
    <div className="card">
      <label className="f" style={{ maxWidth: 420, marginBottom: 12 }}>
        เชิญใคร (บันทึกไว้ดูเอง ไม่ส่งให้ใคร)
        <input value={label} maxLength={120} placeholder="เช่น คุณสมชาย ผู้จัดการลาน B" onChange={(e) => setLabel(e.target.value)} />
      </label>
      <RolePicker roles={roles} role={role} onRole={setRole} />
      {scoped && <SitePicker sites={sites} value={picked} onChange={setPicked} required={role === 'site_manager'} />}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy || (role === 'site_manager' && picked.length === 0)}
          onClick={async () => {
            setBusy(true);
            const ok = await onInvite({ role, siteIds: scoped ? picked : undefined, label: label || undefined });
            setBusy(false);
            if (ok) { setLabel(''); setPicked([]); }
          }}>
          สร้างลิงก์เชิญ
        </button>
        <span className="muted small">ลิงก์ใช้ได้ครั้งเดียว หมดอายุใน 7 วัน</span>
      </div>
    </div>
  );
}

function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="banner green" style={{ marginTop: 14 }}>
      <strong>สร้างลิงก์เชิญแล้ว</strong> — ส่งให้ผู้รับทางช่องทางที่ไว้ใจได้ ลิงก์นี้แสดงครั้งเดียว ถ้าทำหายให้ยกเลิกแล้วสร้างใหม่
      <div className="row" style={{ marginTop: 8 }}>
        <input readOnly value={link} aria-label="ลิงก์เชิญ" style={{ flex: 1, minWidth: 280, fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
          onFocus={(e) => e.target.select()} />
        <button className="btn small" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>
          {copied ? 'คัดลอกแล้ว ✓' : 'คัดลอกลิงก์'}
        </button>
      </div>
    </div>
  );
}
