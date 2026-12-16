'use client';

import { Integration, mappingStatus } from '@/lib/integrations';

export default function MappingTable({ mappings, actions }: { mappings: Integration['mappings']; actions?: (m: Integration['mappings'][number]) => React.ReactNode }) {
  if (mappings.length === 0) return <p className="muted small">ยังไม่ได้จับคู่ stream กับลานจอด</p>;
  return (
    <table style={{ marginTop: 12 }}>
      <thead><tr><th>Stream ID</th><th>ลาน / โซน</th><th>สถานะ</th><th>ล่าสุด</th><th>อายุข้อมูล</th>{actions && <th />}</tr></thead>
      <tbody>
        {mappings.map((m) => {
          const st = mappingStatus(m);
          return (
            <tr key={m.id}>
              <td><code>{m.externalStreamId}</code></td>
              <td>{m.siteName}{m.zoneName ? ` · ${m.zoneName}` : ' · ทั้งลาน'}</td>
              <td><span className={`chip ${st.tone}`}>{st.text}</span></td>
              <td className="small">{m.lastObservedAt ? `${m.available ?? '?'}/${m.capacity ?? '?'} · ${new Date(m.lastObservedAt).toLocaleTimeString('th-TH')}` : '—'}</td>
              <td className="small">{m.freshnessSeconds} วิ</td>
              {actions && <td>{actions(m)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

