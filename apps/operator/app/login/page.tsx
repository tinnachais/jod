'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError, BASE, setSession } from '@/lib/api';
import { PENDING_INVITE } from '@/lib/labels';

/**
 * "password" on jod.guru (deploy/): JOD accounts — e-mail + password, mobile number verified by SMS OTP at sign-up
 * (decision D21). Unset locally: the seeded dev users below.
 */
const ACCOUNTS = process.env.NEXT_PUBLIC_SIGNIN === 'password';

const USERS = [
  { sub: 'dev-owner', label: 'เจ้าของลาน (ผู้ให้บริการตัวอย่าง)', note: 'แก้ไขได้ทุกลานในองค์กร' },
  { sub: 'dev-site-manager', label: 'ผู้จัดการลาน B', note: 'แก้ได้เฉพาะลาน B' },
  { sub: 'dev-integrator', label: 'ผู้เชื่อมระบบ', note: 'ดูลาน A และจัดการการเชื่อมข้อมูล' },
  { sub: 'dev-other-owner', label: 'เจ้าของอีกองค์กร', note: 'ต้องไม่เห็นข้อมูลขององค์กรแรก' },
  { sub: 'dev-moderator', label: 'ผู้ตรวจข้อมูล JOD', note: 'อนุมัติ/ตีกลับลานจอดและคำขอ' },
  { sub: 'dev-ops', label: 'ฝ่ายปฏิบัติการ JOD', note: 'เปิดการเชื่อมข้อมูลและกำหนดแหล่งหลัก' },
  { sub: 'dev-newcomer', label: 'ผู้ใช้ใหม่', note: 'ยังไม่มีสิทธิ์ ใช้ทดลองรับลิงก์เชิญเข้าทีม' },
];

interface Verification {
  verificationId: string;
  phoneMasked?: string;
  resendAfterSeconds: number;
}
interface SessionOut {
  accessToken: string;
  user: { id: string; displayName: string | null };
}

type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

const wide = { width: '100%', justifyContent: 'center' } as const;

export default function LoginPage() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);

  function done(s: SessionOut) {
    setSession({ token: s.accessToken, label: s.user.displayName ?? 'ผู้ใช้ JOD' });
    router.replace(sessionStorage.getItem(PENDING_INVITE) ? '/invite' : '/sites');
  }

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
      {ACCOUNTS ? (
        <Accounts onSession={done} />
      ) : (
        <>
          {err && <div className="banner red">{err}</div>}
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

function Accounts({ onSession }: { onSession: (s: SessionOut) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [v, setV] = useState<Verification | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function go(m: Mode) {
    setMode(m);
    setErr(null);
    setInfo(null);
    setCode('');
  }
  function gotCode(x: Verification, next: Mode) {
    setV(x);
    setWait(x.resendAfterSeconds);
    setCode('');
    setErr(null);
    setInfo(null);
    setMode(next);
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่');
    } finally {
      setBusy(false);
    }
  }

  const login = () =>
    run(async () => {
      const r = await api<{ session?: SessionOut; verification?: Verification }>('/auth/login', { method: 'POST', body: { email, password } });
      if (r.session) return onSession(r.session);
      if (r.verification) {
        gotCode(r.verification, 'verify');
        setInfo('บัญชีนี้ยังยืนยันเบอร์มือถือไม่เสร็จ เราส่งรหัสใหม่ให้แล้ว');
      }
    });
  const register = () =>
    run(async () => gotCode(await api<Verification>('/auth/register', { method: 'POST', body: { email, password, displayName: name, phone } }), 'verify'));
  const verify = () =>
    run(async () => onSession(await api<SessionOut>('/auth/verify-phone', { method: 'POST', body: { verificationId: v!.verificationId, code } })));
  const resend = () =>
    run(async () => {
      const x = await api<Verification>('/auth/otp/resend', { method: 'POST', body: { verificationId: v!.verificationId } });
      gotCode({ ...x, phoneMasked: x.phoneMasked ?? v?.phoneMasked }, mode);
      setInfo('ส่งรหัสใหม่แล้ว');
    });
  const forgot = () =>
    run(async () => {
      gotCode(await api<Verification>('/auth/password/forgot', { method: 'POST', body: { email } }), 'reset');
      setInfo('ถ้ามีบัญชีของอีเมลนี้ เราได้ส่งรหัสไปที่เบอร์มือถือที่ยืนยันไว้แล้ว');
    });
  const reset = () =>
    run(async () =>
      onSession(await api<SessionOut>('/auth/password/reset', { method: 'POST', body: { verificationId: v!.verificationId, code, newPassword } })),
    );

  const submit = (fn: () => void) => (e: React.FormEvent) => {
    e.preventDefault();
    if (!busy) fn();
  };

  const codeInput = (
    <label className="f">
      รหัส OTP 6 หลัก
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        autoFocus
        required
      />
    </label>
  );
  const resendButton = (
    <button type="button" className="btn secondary small" disabled={busy || wait > 0} onClick={resend}>
      {wait > 0 ? `ขอรหัสใหม่ได้ใน ${wait} วินาที` : 'ส่งรหัสอีกครั้ง'}
    </button>
  );
  const textLink = { background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--forest)', textDecoration: 'underline', cursor: 'pointer' } as const;

  return (
    <>
      {(mode === 'login' || mode === 'register') && (
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'login'} onClick={() => go('login')}>เข้าสู่ระบบ</button>
          <button role="tab" aria-selected={mode === 'register'} onClick={() => go('register')}>สมัครใช้งาน</button>
        </div>
      )}
      {info && <div className="banner green">{info}</div>}
      {err && <div className="banner red">{err}</div>}

      {mode === 'login' && (
        <form onSubmit={submit(login)}>
          <label className="f">อีเมล<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="f">รหัสผ่าน<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <button className="btn" style={wide} disabled={busy}>{busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}</button>
          <p className="small" style={{ marginTop: 14 }}>
            <button type="button" style={textLink} onClick={() => go('forgot')}>ลืมรหัสผ่าน?</button>
          </p>
        </form>
      )}

      {mode === 'register' && (
        <form onSubmit={submit(register)}>
          <p className="sub">สมัครฟรี · หลังสมัครจะยังไม่มีสิทธิ์จัดการลาน จนกว่าจะยื่นยืนยันองค์กรหรือได้รับเชิญเข้าทีม</p>
          <label className="f">ชื่อ-นามสกุล<input autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label className="f">อีเมล<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="f">
            เบอร์มือถือ (รับรหัส OTP)
            <input type="tel" inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </label>
          <label className="f">
            รหัสผ่าน (อย่างน้อย 10 ตัว มีตัวอักษรและตัวเลข)
            <input type="password" autoComplete="new-password" minLength={10} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="btn" style={wide} disabled={busy}>{busy ? 'กำลังส่งรหัส…' : 'สมัครและรับรหัส OTP'}</button>
        </form>
      )}

      {mode === 'verify' && v && (
        <form onSubmit={submit(verify)}>
          <h1 style={{ fontSize: 22 }}>ยืนยันเบอร์มือถือ</h1>
          <p className="sub">ใส่รหัส 6 หลักที่ส่งทาง SMS ไปที่ {v.phoneMasked ?? 'เบอร์ของคุณ'} (ใช้ได้ 5 นาที)</p>
          {codeInput}
          <button className="btn" style={wide} disabled={busy || code.length !== 6}>ยืนยันและเข้าสู่ระบบ</button>
          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            {resendButton}
            <button type="button" className="btn secondary small" onClick={() => go('register')}>แก้ไขเบอร์</button>
          </div>
        </form>
      )}

      {mode === 'forgot' && (
        <form onSubmit={submit(forgot)}>
          <h1 style={{ fontSize: 22 }}>ลืมรหัสผ่าน</h1>
          <p className="sub">เราจะส่งรหัสทาง SMS ไปที่เบอร์มือถือที่ยืนยันไว้กับบัญชี</p>
          <label className="f">อีเมลของบัญชี<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <button className="btn" style={wide} disabled={busy}>ส่งรหัส</button>
          <p className="small" style={{ marginTop: 14 }}>
            <button type="button" style={textLink} onClick={() => go('login')}>กลับไปเข้าสู่ระบบ</button>
          </p>
        </form>
      )}

      {mode === 'reset' && v && (
        <form onSubmit={submit(reset)}>
          <h1 style={{ fontSize: 22 }}>ตั้งรหัสผ่านใหม่</h1>
          {codeInput}
          <label className="f">
            รหัสผ่านใหม่ (อย่างน้อย 10 ตัว มีตัวอักษรและตัวเลข)
            <input type="password" autoComplete="new-password" minLength={10} maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </label>
          <button className="btn" style={wide} disabled={busy || code.length !== 6}>ตั้งรหัสผ่านและเข้าสู่ระบบ</button>
          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            {resendButton}
            <button type="button" className="btn secondary small" onClick={() => go('login')}>ยกเลิก</button>
          </div>
        </form>
      )}
    </>
  );
}
