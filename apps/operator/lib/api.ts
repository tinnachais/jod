'use client';
import { errorTh } from './labels';

/** Sub-path the portal is served under ('' locally). next/link and the router add it; raw URLs must. */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const API = process.env.NEXT_PUBLIC_JOD_API ?? 'http://localhost:3000/v1';
const KEY = 'jod.operator.session';

export interface Session {
  token: string;
  label: string;
  /** Set when signed in through an external provider (PSS ID): logout also ends that session. */
  provider?: 'pssid';
}

export function getSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function setSession(s: Session | null) {
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
  else sessionStorage.removeItem(KEY);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { problems?: string[] },
  ) {
    super(message);
  }
}

/** Bearer-token fetch to the JOD API. Tokens live in sessionStorage only (cleared with the tab). */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const s = getSession();
  const res = await fetch(API + path, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(s ? { authorization: `Bearer ${s.token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (res.status === 401) {
    setSession(null);
    if (typeof window !== 'undefined' && !location.pathname.startsWith(`${BASE}/login`)) location.href = `${BASE}/login`;
  }
  if (!res.ok) throw new ApiError(res.status, json.code ?? 'ERROR', errorTh(json.code, json.message ?? res.statusText), json.details);
  return json as T;
}

export interface Me {
  id: string;
  displayName: string | null;
  memberships: { orgId: string; orgName: string; orgKind: string; orgStatus: string; role: string; siteIds: string[] }[];
  capabilities: { operator: boolean; moderator: boolean; platformOps: boolean };
}
