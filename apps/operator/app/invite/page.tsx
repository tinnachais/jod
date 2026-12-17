'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError, getSession } from '@/lib/api';
import { PENDING_INVITE, ROLE } from '@/lib/labels';

interface Preview { orgName: string; role: string; siteNames: string[]; expiresAt: string; status: 'open' | 'used' | 'revoked' | 'expired' }
const CLOSED: Record<string, string> = {
  used: 'ลิงก์นี้ถูกใช้ไปแล้ว ขอให้ผู้เชิญสร้างลิงก์ใหม่',
  revoked: 'ผู้เชิญยกเลิกลิงก์นี้แล้ว',
  expired: 'ลิงก์นี้หมดอายุแล้ว (ใช้ได้ 7 วัน) ขอให้ผู้เชิญสร้างลิงก์ใหม่',
};

/** Accepts a team invitation. The token arrives in the URL fragment and is kept in this tab only until used. */
export default function InvitePage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [signedIn, setSignedIn] = useState(false);
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fromHash = location.hash.slice(1);
    if (fromHash) {
      sessionStorage.setItem(PENDING_INVITE, fromHash);
      history.replaceState(null, '', location.pathname); // drop the token from the address bar and history
    }
    const t = fromHash || sessionStorage.getItem(PENDING_INVITE);
    setToken(t);
    setSignedIn(!!getSession());
    if (t && getSession()) {
      api<Preview>('/operator/invitations/preview', { method: 'POST', body: { token: t } })
        .then((r) => {
          setPv(r);
          // A closed link is of no further use: forget it so later sign-ins in this tab don't land here.
          if (r.status !== 'open') sessionStorage.removeItem(PENDING_INVITE);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) sessionStorage.removeItem(PENDING_INVITE);
          setErr(e instanceof ApiError && e.status === 404 ? 'ไม่พบคำเชิญนี้ ตรวจว่าคัดลอกลิงก์มาครบ' : e.message);
        });
    }
  }, []);

  async function accept() {
    if (!token) return;
    setBusy(true);
    setErr(null);
    try {
      await api('/operator/invitations/accept', { method: 'POST', body: { token } });
      sessionStorage.removeItem(PENDING_INVITE);
      router.push(pv?.role === 'integration_engineer' ? '/integrations' : '/sites');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'รับคำเชิญไม่สำเร็จ');
      setBusy(false);
    }
  }

  const discard = () => {
    sessionStorage.removeItem(PENDING_INVITE);
    router.push(signedIn ? '/sites' : '/login');
  };

  return (
    <div className="login">
      <div className="row" style={{ gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 30, fontWeight: 800, color: 'var(--forest)' }}>จอด</span>
        <span className="chip grey">สำหรับเจ้าของลานจอด</span>
      </div>
      <h1 style={{ fontSize: 22 }}>คำเชิญเข้าร่วมทีม</h1>
      {token === undefined ? (
        <p className="muted">กำลังโหลด…</p>
      ) : !token ? (
        <div className="banner grey">ไม่พบคำเชิญ เปิดจากลิงก์ที่ได้รับอีกครั้ง</div>
      ) : !signedIn ? (
        <>
          <p className="sub">เข้าสู่ระบบก่อน แล้วระบบจะพากลับมาที่คำเชิญนี้</p>
          <Link className="btn" href="/login">เข้าสู่ระบบเพื่อรับคำเชิญ</Link>
        </>
      ) : (
        <>
          {err && <div className="banner red" role="alert">{err}</div>}
          {pv && (
            <div className="card">
              <p style={{ margin: '0 0 6px' }}>
                <strong>{pv.orgName}</strong> เชิญคุณเป็น <span className="chip green">{ROLE[pv.role] ?? pv.role}</span>
              </p>
              {pv.siteNames.length > 0 && <p className="small" style={{ margin: '0 0 6px' }}>ลานที่ดูแล: {pv.siteNames.join(', ')}</p>}
              <p className="muted small" style={{ margin: 0 }}>
                ใช้ได้ถึง {new Date(pv.expiresAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })} · เข้าสู่ระบบอยู่ในชื่อ {getSession()?.label}
              </p>
              {pv.status === 'open' ? (
                <div className="row" style={{ marginTop: 16 }}>
                  <button className="btn" disabled={busy} onClick={accept}>รับคำเชิญ</button>
                  <button className="btn secondary" onClick={discard}>ไม่ใช่ฉัน / ไม่รับ</button>
                </div>
              ) : (
                <div className="banner amber" style={{ marginTop: 14, marginBottom: 0 }}>{CLOSED[pv.status]}</div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
