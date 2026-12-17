'use client';

import { useState } from 'react';
import PinMap from '@/components/PinMap';
import { AMENITY, DIRECTION, SITE_TYPE, TRI, UNIT, VEHICLE, WEEKDAY, ZONE_KIND } from '@/lib/labels';
import type { Draft, Entrance, Hours, Rate, Tri, Zone } from '@/lib/types';

const TABS = ['ข้อมูลทั่วไป', 'ทางเข้า', 'โซน', 'ค่าบริการ', 'เวลาเปิด'] as const;

/** O04 site editor. Pure form state; saving/submitting is done by the page. */
export default function SiteEditor({ value, onChange, readOnly }: { value: Draft; onChange: (d: Draft) => void; readOnly: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('ข้อมูลทั่วไป');
  const d = value;
  const set = (patch: Partial<Draft>) => onChange({ ...d, ...patch });
  const fs = { disabled: readOnly };
  const pins = d.entrances.map((e) => ({ point: e.point, label: e.nameTh }));

  return (
    <div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t}
            {t === 'ทางเข้า' && ` (${d.entrances.length})`}
            {t === 'โซน' && ` (${d.zones.length})`}
          </button>
        ))}
      </div>

      <fieldset {...fs} style={{ border: 0, padding: 0, margin: 0 }}>
        {tab === 'ข้อมูลทั่วไป' && (
          <>
            <div className="grid">
              <Text label="ชื่อ (ไทย) *" value={d.nameTh} onChange={(v) => set({ nameTh: v })} />
              <Text label="ชื่อ (อังกฤษ)" value={d.nameEn ?? ''} onChange={(v) => set({ nameEn: v })} />
              <label className="f">
                ประเภท *
                <select value={d.siteType} onChange={(e) => set({ siteType: e.target.value })}>
                  {Object.entries(SITE_TYPE).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <Text label="ที่อยู่ (ไทย)" value={d.addressTh ?? ''} onChange={(v) => set({ addressTh: v })} />
              <Text label="ที่อยู่ (อังกฤษ)" value={d.addressEn ?? ''} onChange={(v) => set({ addressEn: v })} />
              <Text label="จังหวัด" value={d.province ?? ''} onChange={(v) => set({ province: v })} />
              <Text label="เขต/อำเภอ" value={d.district ?? ''} onChange={(v) => set({ district: v })} />
              <Text label="ชื่อเรียกอื่น (คั่นด้วย ,)" value={d.aliases.join(', ')}
                onChange={(v) => set({ aliases: v.split(',').map((s) => s.trim()).filter(Boolean) })} />
              <Text label="โทรศัพท์" value={d.contact.phone ?? ''} onChange={(v) => set({ contact: { ...d.contact, phone: v || undefined } })} />
              <Text label="เว็บไซต์ (https://)" value={d.contact.website ?? ''} onChange={(v) => set({ contact: { ...d.contact, website: v || undefined } })} />
            </div>
            <h2>ตำแหน่งหมุด</h2>
            <PinMap site={d.point} entrances={pins} mode="site" readOnly={readOnly} onSite={(point) => set({ point })} />
            <PointInput value={d.point} onChange={(point) => set({ point })} />
            <h2>สิ่งอำนวยความสะดวก</h2>
            <TriGrid labels={AMENITY} value={d.amenities} onChange={(amenities) => set({ amenities })} />
            <h2>ประเภทรถที่รับ</h2>
            <TriGrid labels={VEHICLE} value={d.vehicleRules} onChange={(vehicleRules) => set({ vehicleRules })} />
          </>
        )}

        {tab === 'ทางเข้า' && (
          <>
          <PinMap site={d.point} entrances={pins} mode="entrances" readOnly={readOnly}
            onEntrance={(i, point) => set({ entrances: d.entrances.map((e, j) => (j === i ? { ...e, point } : e)) })} />
          <ListEditor<Entrance>
            items={d.entrances}
            onChange={(entrances) => set({ entrances })}
            // ~20 m south of the site pin so the new numbered pin doesn't hide it; drag it to the real gate.
            add={() => ({ nameTh: '', point: { lat: Math.round((d.point.lat - 0.0002) * 1e6) / 1e6, lng: d.point.lng }, direction: 'both' })}
            addLabel="เพิ่มทางเข้า"
            hint="ระบุตำแหน่งประตูจริง แอปจะนำทางไปที่จุดนี้ ไม่ใช่กลางอาคาร ทางเข้าต้องอยู่ห่างจากหมุดไม่เกิน 1.5 กม."
            render={(e, up) => (
              <>
                <div className="grid">
                  <Text label="ชื่อทางเข้า (ไทย) *" value={e.nameTh} onChange={(v) => up({ nameTh: v })} />
                  <Text label="ชื่อ (อังกฤษ)" value={e.nameEn ?? ''} onChange={(v) => up({ nameEn: v })} />
                  <label className="f">
                    ทิศทาง
                    <select value={e.direction} onChange={(x) => up({ direction: x.target.value as Entrance['direction'] })}>
                      {Object.entries(DIRECTION).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <Num label="ความสูงไม่เกิน (ซม.)" value={e.clearanceCm ?? null} onChange={(v) => up({ clearanceCm: v })} />
                  <Text label="หมายเหตุ (เช่น เวลาเปิดประตู)" value={e.notes ?? ''} onChange={(v) => up({ notes: v })} />
                </div>
                <PointInput value={e.point} onChange={(point) => up({ point })} />
              </>
            )}
          />
          </>
        )}

        {tab === 'โซน' && (
          <>
            <label className="f" style={{ maxWidth: 420, marginBottom: 16 }}>
              การนับที่ว่างของทั้งลาน
              <select value={d.aggregateMode} onChange={(e) => set({ aggregateMode: e.target.value as Draft['aggregateMode'] })}>
                <option value="site">ระบบส่งยอดรวมของทั้งลานมาโดยตรง</option>
                <option value="zones">รวมจากโซนที่นับได้ (เช่น แต่ละชั้น)</option>
              </select>
            </label>
            <ListEditor<Zone>
              items={d.zones}
              onChange={(zones) => set({ zones })}
              add={() => ({ nameTh: '', kind: 'floor', countable: true })}
              addLabel="เพิ่มโซน"
              hint="อย่าตั้งให้ทั้งอาคารและชั้นย่อยของอาคารนั้น “นับได้” พร้อมกัน เพราะจะนับซ้ำ"
              render={(z, up) => (
                <div className="grid">
                  <Text label="ชื่อโซน (ไทย) *" value={z.nameTh} onChange={(v) => up({ nameTh: v })} />
                  <label className="f">
                    ประเภท
                    <select value={z.kind} onChange={(e) => up({ kind: e.target.value as Zone['kind'] })}>
                      {Object.entries(ZONE_KIND).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <Num label="จำนวนช่องจอด" value={z.nominalCapacity ?? null} onChange={(v) => up({ nominalCapacity: v })} />
                  <label className="f">
                    อยู่ภายใต้
                    <select value={z.parentId ?? ''} onChange={(e) => up({ parentId: e.target.value || null })}>
                      <option value="">—</option>
                      {d.zones.filter((o) => o.id && o.id !== z.id).map((o) => (
                        <option key={o.id} value={o.id}>{o.nameTh}</option>
                      ))}
                    </select>
                  </label>
                  <label className="row small" style={{ fontWeight: 700 }}>
                    <input type="checkbox" checked={z.countable} onChange={(e) => up({ countable: e.target.checked })} /> นับที่ว่างในโซนนี้
                  </label>
                </div>
              )}
            />
            <p className="muted small">โซนใหม่จะเลือกเป็น “อยู่ภายใต้” ได้หลังบันทึกร่างครั้งแรก</p>
          </>
        )}

        {tab === 'ค่าบริการ' && (
          <ListEditor<Rate>
            items={d.rates}
            onChange={(rates) => set({ rates })}
            add={() => ({ vehicleType: 'car', labelTh: '', baseAmountSatang: null, unit: 'hour' })}
            addLabel="เพิ่มอัตรา"
            hint="ราคาที่แอปเปรียบเทียบได้คือราคาต่อชั่วโมงเท่านั้น เงื่อนไขอื่นให้เขียนเป็นข้อความ แอปจะไม่คำนวณราคาแทน"
            render={(r, up) => (
              <div className="grid">
                <label className="f">
                  ประเภทรถ
                  <select value={r.vehicleType} onChange={(e) => up({ vehicleType: e.target.value })}>
                    {Object.entries(VEHICLE).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <Text label="ชื่ออัตรา (ไทย) *" value={r.labelTh} onChange={(v) => up({ labelTh: v })} />
                <label className="f">
                  ราคา (บาท)
                  <input type="number" min={0} step="0.01" value={r.baseAmountSatang == null ? '' : r.baseAmountSatang / 100}
                    onChange={(e) => up({ baseAmountSatang: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })} />
                </label>
                <label className="f">
                  หน่วย
                  <select value={r.unit} onChange={(e) => up({ unit: e.target.value as Rate['unit'] })}>
                    {Object.entries(UNIT).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <Text label="เงื่อนไข (ไทย)" value={r.conditionsTh ?? ''} onChange={(v) => up({ conditionsTh: v })} />
                <Text label="เงื่อนไข (อังกฤษ)" value={r.conditionsEn ?? ''} onChange={(v) => up({ conditionsEn: v })} />
              </div>
            )}
          />
        )}

        {tab === 'เวลาเปิด' && <HoursEditor value={d.hours} onChange={(hours) => set({ hours })} />}
      </fieldset>
    </div>
  );
}

function Text({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="f">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Num({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <label className="f">
      {label}
      <input type="number" min={0} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Math.round(Number(e.target.value)))} />
    </label>
  );
}

function PointInput({ value, onChange }: { value: { lat: number; lng: number }; onChange: (p: { lat: number; lng: number }) => void }) {
  const osm = `https://www.openstreetmap.org/?mlat=${value.lat}&mlon=${value.lng}#map=18/${value.lat}/${value.lng}`;
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      <label className="f">
        ละติจูด
        <input type="number" step="0.000001" value={value.lat} onChange={(e) => onChange({ ...value, lat: Number(e.target.value) })} />
      </label>
      <label className="f">
        ลองจิจูด
        <input type="number" step="0.000001" value={value.lng} onChange={(e) => onChange({ ...value, lng: Number(e.target.value) })} />
      </label>
      <label className="f" style={{ flex: 1, minWidth: 240 }}>
        วางพิกัดจากแผนที่ (เช่น 13.7456, 100.5340)
        <input
          placeholder="13.7456, 100.5340"
          onPaste={(e) => {
            const m = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(e.clipboardData.getData('text'));
            if (m) {
              e.preventDefault();
              onChange({ lat: Number(m[1]), lng: Number(m[2]) });
            }
          }}
        />
      </label>
      <a className="btn secondary small" href={osm} target="_blank" rel="noreferrer">
        ตรวจบนแผนที่ ↗
      </a>
    </div>
  );
}

function TriGrid({ labels, value, onChange }: { labels: Record<string, string>; value: Record<string, Tri>; onChange: (v: Record<string, Tri>) => void }) {
  return (
    <div className="grid">
      {Object.entries(labels).map(([k, label]) => (
        <label key={k} className="f">
          {label}
          <select value={value[k] ?? 'unknown'} onChange={(e) => onChange({ ...value, [k]: e.target.value as Tri })}>
            {Object.entries(TRI).map(([tk, tv]) => (
              <option key={tk} value={tk}>{tv}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

function ListEditor<T>({ items, onChange, add, addLabel, hint, render }: {
  items: T[]; onChange: (items: T[]) => void; add: () => T; addLabel: string; hint: string;
  render: (item: T, update: (patch: Partial<T>) => void) => React.ReactNode;
}) {
  return (
    <div>
      <p className="muted small">{hint}</p>
      {items.map((it, i) => (
        <div className="list-item" key={i}>
          <div className="row" style={{ marginBottom: 8 }}>
            <strong>#{i + 1}</strong>
            <span className="spacer" />
            <button type="button" className="btn small secondary" onClick={() => onChange(items.filter((_, j) => j !== i))}>
              ลบ
            </button>
          </div>
          {render(it, (patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x))))}
        </div>
      ))}
      <button type="button" className="btn secondary" onClick={() => onChange([...items, add()])}>
        + {addLabel}
      </button>
    </div>
  );
}

function HoursEditor({ value, onChange }: { value: Hours[]; onChange: (h: Hours[]) => void }) {
  const byDay = (d: number) => value.find((h) => h.weekday === d);
  const setDay = (d: number, h: Hours | null) => onChange([...value.filter((x) => x.weekday !== d), ...(h ? [h] : [])].sort((a, b) => a.weekday - b.weekday));
  return (
    <table>
      <thead>
        <tr><th>วัน</th><th>สถานะ</th><th>เปิด</th><th>ปิด</th><th /></tr>
      </thead>
      <tbody>
        {WEEKDAY.map((name, d) => {
          const h = byDay(d);
          const mode = !h ? 'closed' : h.is24h ? '24h' : 'hours';
          return (
            <tr key={d}>
              <td>{name}</td>
              <td>
                <select aria-label={`สถานะวัน${name}`} value={mode}
                  onChange={(e) => setDay(d, e.target.value === 'closed' ? null : e.target.value === '24h'
                    ? { weekday: d, opens: '00:00', closes: '00:00', is24h: true } : { weekday: d, opens: '06:00', closes: '22:00', is24h: false })}>
                  <option value="hours">เปิดตามเวลา</option>
                  <option value="24h">เปิด 24 ชม.</option>
                  <option value="closed">ปิด</option>
                </select>
              </td>
              <td>{mode === 'hours' && <input type="time" aria-label={`เวลาเปิดวัน${name}`} value={h!.opens} onChange={(e) => setDay(d, { ...h!, opens: e.target.value })} />}</td>
              <td>{mode === 'hours' && <input type="time" aria-label={`เวลาปิดวัน${name}`} value={h!.closes} onChange={(e) => setDay(d, { ...h!, closes: e.target.value })} />}</td>
              <td className="muted small">{mode === 'hours' && h!.closes <= h!.opens ? 'ปิดหลังเที่ยงคืน (ข้ามวัน)' : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
