'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BASE, setSession } from '@/lib/api';
import { PENDING_INVITE } from '@/lib/labels';

/** "line" on jod.guru (deploy/): sign in with LINE into a JOD account. Unset locally: the seeded dev users below. */
const LINE = process.env.NEXT_PUBLIC_SIGNIN === 'line';

const USERS = [
  { sub: 'dev-owner', label: 'เจ้าของลาน (ผู้ให้บริการตัวอย่าง)', note: 'แก้ไขได้ทุกลานในองค์กร' },
  { sub: 'dev-site-manager', label: 'ผู้จัดการลาน B', note: 'แก้ได้เฉพาะลาน B' },
  { sub: 'dev-integrator', label: 'ผู้เชื่อมระบบ', note: 'ดูลาน A และจัดการการเชื่อมข้อมูล' },
  { sub: 'dev-other-owner', label: 'เจ้าของอีกองค์กร', note: 'ต้องไม่เห็นข้อมูลขององค์กรแรก' },
  { sub: 'dev-moderator', label: 'ผู้ตรวจข้อมูล JOD', note: 'อนุมัติ/ตีกลับลานจอดและคำขอ' },
  { sub: 'dev-ops', label: 'ฝ่ายปฏิบัติการ JOD', note: 'เปิดการเชื่อมข้อมูลและกำหนดแหล่งหลัก' },
  { sub: 'dev-newcomer', label: 'ผู้ใช้ใหม่', note: 'ยังไม่มีสิทธิ์ ใช้ทดลองรับลิงก์เชิญเข้าทีม' },
];

const SIGNIN_ERROR: Record<string, string> = {
  access_denied: 'ยกเลิกการเข้าสู่ระบบแล้ว',
  expired: 'การเข้าสู่ระบบหมดเวลา กรุณาลองใหม่',
  state_mismatch: 'การเข้าสู่ระบบไม่ถูกต้อง กรุณาลองใหม่',
  provider_unavailable: 'ติดต่อระบบเข้าสู่ระบบไม่ได้ในขณะนี้ กรุณาลองใหม่ภายหลัง',
  not_configured: 'ยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย LINE (ผู้ดูแลระบบต้องใส่ LINE channel ก่อน)',
  account_disabled: 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแล JOD',
};

export default function LoginPage() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);

  // Return from LINE: the callback route puts the JOD session token in the fragment. Store it, then clear the URL.
  useEffect(() => {
    if (!location.hash) return;
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const token = h.get('token');
    if (token) {
      setSession({ token, label: h.get('name') ?? 'ผู้ใช้ LINE' });
      router.replace(sessionStorage.getItem(PENDING_INVITE) ? '/invite' : '/sites');
    } else if (h.get('error')) {
      setErr(SIGNIN_ERROR[h.get('error')!] ?? 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
    }
  }, [router]);

  async function devSignIn(sub: string, label: string) {
    setErr(null);
    const res = await fetch(`${BASE}/api/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subject: sub }) });
    if (!res.ok) {
      setErr('ยังไม่ได้เปิดการเข้าสู่ระบบสำหรับนักพัฒนา (ตั้งค่า DEV_AUTH_SECRET)');
      return;
    }
    const { token } = await res.json();
    setSession({ token, label });
    if (sessionStorage.getItem(PENDING_INVITE)) return router.push('/invite');
    router.push(sub === 'dev-moderator' || sub === 'dev-ops' ? '/admin/review' : '/sites');
  }

  return (
    <div className="login">
      <div className="row" style={{ gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 30, fontWeight: 800, color: 'var(--forest)' }}>จอด</span>
        <span className="chip grey">สำหรับเจ้าของลานจอด</span>
      </div>
      {err && <div className="banner red">{err}</div>}
      {LINE ? (
        <>
          <h1 style={{ fontSize: 22 }}>เข้าสู่ระบบ</h1>
          <p className="sub">ใช้บัญชี LINE ของคุณ · ผู้ใช้ใหม่จะยังไม่มีสิทธิ์จนกว่าจะได้รับเชิญเข้าทีมหรือยืนยันองค์กร</p>
          {/* A full navigation (not fetch): the route redirects to LINE. */}
          <a
            className="btn"
            href={`${BASE}/api/auth/start`}
            style={{ width: '100%', justifyContent: 'center', background: '#06C755', borderColor: '#06C755', color: '#fff' }}
          >
            เข้าสู่ระบบด้วย LINE
          </a>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 22 }}>เข้าสู่ระบบ (โหมดพัฒนา)</h1>
          <p className="sub">เลือกผู้ใช้ตัวอย่างเพื่อทดลอง</p>
          {USERS.map((u) => (
            <button key={u.sub} className="list-item" style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => devSignIn(u.sub, u.label)}>
              <strong>{u.label}</strong>
              <div className="muted small">{u.note}</div>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
