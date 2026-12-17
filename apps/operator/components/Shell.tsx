'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import { api, BASE, getSession, Me, setSession } from '@/lib/api';
import { PENDING_INVITE, ROLE } from '@/lib/labels';

const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

export default function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    if (!getSession()) {
      router.replace('/login');
      return;
    }
    api<Me>('/me').then(setMe).catch(() => router.replace('/login'));
  }, [router]);

  if (!me) return <main className="muted">กำลังโหลด…</main>;
  const link = (href: string, text: string) => (
    <Link href={href} className={path === href || (href !== '/' && path.startsWith(href + '/')) ? 'active' : ''}>
      {text}
    </Link>
  );
  const roles = [...new Set(me.memberships.map((m) => `${ROLE[m.role] ?? m.role} · ${m.orgName}`))];
  return (
    <MeContext.Provider value={me}>
      <div className="shell">
        <nav className="nav" aria-label="เมนูหลัก">
          <div className="brand">
            จอด <i aria-hidden />
          </div>
          {me.capabilities.operator && (
            <>
              <div className="sect">ลานจอดของฉัน</div>
              {link('/sites', 'ลานจอด')}
              {link('/integrations', 'การเชื่อมข้อมูล')}
              {me.memberships.some((m) => ['owner', 'org_admin'].includes(m.role) && m.orgKind === 'operator' && m.orgStatus === 'verified') &&
                link('/team', 'ทีมงาน')}
            </>
          )}
          {link('/claim', 'ยืนยันองค์กร')}
          {(me.capabilities.moderator || me.capabilities.platformOps) && (
            <>
              <div className="sect">JOD</div>
              {me.capabilities.moderator && link('/admin/review', 'คิวตรวจข้อมูล')}
              {me.capabilities.platformOps && link('/admin/integrations', 'แหล่งข้อมูลทั้งหมด')}
            </>
          )}
          <div className="who">
            <div style={{ fontWeight: 700, color: '#fff' }}>{me.displayName ?? getSession()?.label}</div>
            {roles.map((r) => (
              <div key={r}>{r}</div>
            ))}
            <button
              className="btn small secondary"
              style={{ marginTop: 10 }}
              onClick={() => {
                const provider = getSession()?.provider;
                setSession(null);
                sessionStorage.removeItem(PENDING_INVITE); // the next person on this tab must not inherit an invite
                if (provider === 'pssid') location.assign(`${BASE}/api/auth/logout`); // ends the PSS ID session too
                else router.replace('/login');
              }}
            >
              ออกจากระบบ
            </button>
          </div>
        </nav>
        <main>{children}</main>
      </div>
    </MeContext.Provider>
  );
}
