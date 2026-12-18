/** Thai mobile numbers: accepts 0812345678 / +66 81 234 5678 / 66-81-234-5678; returns E.164 (+66XXXXXXXXX) or null. */
export function normalizeThaiMobile(input: string): string | null {
  const d = input.replace(/[\s\-().]/g, '');
  const m = /^(?:\+?66|0)([689]\d{8})$/.exec(d);
  return m ? `+66${m[1]}` : null;
}

/** Local format for SMS providers and display: 0812345678. */
export function localThai(e164: string) {
  return '0' + e164.slice(3);
}

/** 081-xxx-5678 style for showing where a code went. */
export function maskPhone(e164: string) {
  const l = localThai(e164);
  return `${l.slice(0, 3)}-xxx-${l.slice(6)}`;
}
