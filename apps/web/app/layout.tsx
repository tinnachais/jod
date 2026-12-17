import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://jod.guru';
const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_URL || '/operator';
/** Synthetic-data deployments say so on every page (deploy/ sets this). */
const DEMO = process.env.NEXT_PUBLIC_JOD_DEMO === 'yes';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'จอด · หาที่จอดรถ ดูที่ว่างแบบสด', template: '%s · จอด' },
  description: 'ค้นหาลานจอดรถใกล้คุณ ดูจำนวนที่ว่าง ค่าจอด เวลาเปิด และทางเข้า',
  openGraph: { siteName: 'จอด · JOD', locale: 'th_TH', type: 'website' },
  robots: DEMO ? { index: false, follow: false } : undefined,
};

export const viewport: Viewport = { themeColor: '#0a4a3e', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>
        <header className="top">
          <Link href="/" className="brand" aria-label="จอด หน้าแรก">
            <i aria-hidden /> จอด
          </Link>
          <nav>
            <Link href="/">ค้นหาที่จอด</Link>
            <a href={OPERATOR}>สำหรับเจ้าของลานจอด</a>
          </nav>
        </header>
        {DEMO && (
          <p className="demo" role="note">
            เว็บทดลอง · ลานจอดและตัวเลขทั้งหมดเป็นข้อมูลตัวอย่าง ยังไม่ใช่บริการจริง
          </p>
        )}
        {children}
        <footer className="foot">
          <span>© จอด · JOD</span>
          <Link href="/policy">ข้อมูลและความเป็นส่วนตัว</Link>
        </footer>
      </body>
    </html>
  );
}
