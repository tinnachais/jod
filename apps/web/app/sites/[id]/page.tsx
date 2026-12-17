import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import LiveAvailability from '@/components/LiveAvailability';
import ShareButton from '@/components/ShareButton';
import SiteMap from '@/components/SiteMap';
import { getSite, type SiteDetail } from '@/lib/api';
import { AMENITY, DIRECTION, OPERATING, SITE_TYPE, TONE, VEHICLE, WEEKDAY, availabilityHeadline, directionsUrl } from '@/lib/format';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).id);
  if (!site) return { title: 'ไม่พบลานจอด' };
  const description = [site.address, site.rateLabel, SITE_TYPE[site.siteType]].filter(Boolean).join(' · ');
  return { title: site.name, description, openGraph: { title: site.name, description }, alternates: { canonical: `/sites/${site.id}` } };
}

export default async function SitePage({ params }: Props) {
  const site = await getSite((await params).id);
  if (!site) notFound();
  const op = OPERATING[site.operatingState];
  const today = weekdayIn(site.timezone);
  const amenities = Object.entries(site.amenities).filter(([, v]) => v === 'YES');
  const vehicles = Object.entries(site.vehicleRules).filter(([, v]) => v === 'yes');

  return (
    <main className="page">
      <Link href="/" className="back">← กลับไปค้นหา</Link>
      <div className="hero">
        <div>
          <h1>{site.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {[SITE_TYPE[site.siteType], site.address].filter(Boolean).join(' · ')}
          </p>
        </div>
        <LiveAvailability siteId={site.id} initial={site.availability} />
        <div className="actions">
          <a className="btn" href={directionsUrl(site.point)} target="_blank" rel="noreferrer">นำทาง</a>
          <ShareButton title={site.name} />
          <span className={`chip ${op.tone}`} style={{ alignSelf: 'center' }}>{op.text}</span>
        </div>
      </div>

      {site.zoneAvailability.length > 0 && (
        <>
          <h2>ที่ว่างรายโซน</h2>
          <ul className="list">
            {site.zoneAvailability.map((z) => (
              <li key={z.id}>
                <span className="grow">{z.name}</span>
                <span className={`chip ${TONE[z.availability.state]}`}>{availabilityHeadline(z.availability)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>ค่าจอด</h2>
      {site.rates.length ? (
        <table>
          <thead><tr><th>ประเภท</th><th>อัตรา</th><th>เงื่อนไข</th></tr></thead>
          <tbody>
            {site.rates.map((r) => (
              <tr key={r.id}><td>{r.label}</td><td>{r.displayAmount}</td><td>{r.conditions ?? '—'}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">ยังไม่มีข้อมูลค่าจอด · โปรดตรวจสอบที่หน้าลาน</p>
      )}

      <h2>เวลาเปิด</h2>
      <Hours site={site} today={today} />

      <h2>ทางเข้าและแผนที่</h2>
      <SiteMap site={site.point} entrances={site.entrances} />
      {site.entrances.length > 0 && (
        <ul className="list" style={{ marginTop: 10 }}>
          {site.entrances.map((e, i) => (
            <li key={e.id}>
              <span className="chip grey">{i + 1}</span>
              <span className="grow">
                <strong>{e.name}</strong>
                <span className="muted small">
                  {' · '}
                  {DIRECTION[e.direction]}
                  {e.clearanceCm ? ` · สูงไม่เกิน ${(e.clearanceCm / 100).toFixed(1)} ม.` : ''}
                  {e.notes ? ` · ${e.notes}` : ''}
                </span>
              </span>
              <a className="btn small secondary" href={directionsUrl(e.point)} target="_blank" rel="noreferrer">นำทางไปทางเข้านี้</a>
            </li>
          ))}
        </ul>
      )}

      {(amenities.length > 0 || vehicles.length > 0) && (
        <>
          <h2>สิ่งอำนวยความสะดวก</h2>
          <div className="actions">
            {vehicles.map(([k]) => <span key={k} className="chip grey">{VEHICLE[k] ?? k}</span>)}
            {amenities.map(([k]) => <span key={k} className="chip green">{AMENITY[k] ?? k}</span>)}
          </div>
        </>
      )}

      <p className="muted small" style={{ marginTop: 28 }}>
        ข้อมูลลานปรับปรุงเมื่อ {new Date(site.updatedAt).toLocaleDateString('th-TH', { dateStyle: 'long', timeZone: site.timezone })} ·
        ค่าจอดและเวลาเปิดอาจเปลี่ยนแปลง โปรดตรวจสอบป้ายที่หน้าลานจอด
      </p>
    </main>
  );
}

function Hours({ site, today }: { site: SiteDetail; today: number }) {
  if (!site.hours.length) return <p className="muted">ไม่ทราบเวลาเปิด</p>;
  const byDay = new Map(site.hours.map((h) => [h.weekday, h]));
  return (
    <table>
      <tbody>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const h = byDay.get(d);
          const text = !h ? 'ปิด' : h.is24h ? 'เปิด 24 ชั่วโมง' : `${h.opens}–${h.closes}${h.overnight ? ' (ข้ามคืน)' : ''}`;
          return (
            <tr key={d} className={d === today ? 'today' : undefined}>
              <td>{WEEKDAY[d]}{d === today ? ' (วันนี้)' : ''}</td>
              <td>{text}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function weekdayIn(timeZone: string): number {
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(new Date());
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day);
}
