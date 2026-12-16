import { Injectable } from '@nestjs/common';

/**
 * Resolves integrations.credential_ref to a shared secret.
 * Supported today: `env:NAME` (development/CI only). Production must plug in a vault-backed
 * resolver (decision pending: infra provider) — see docs/DECISIONS.md.
 */
@Injectable()
export class SecretResolver {
  resolve(ref: string): string | null {
    if (ref.startsWith('env:')) {
      if (process.env.NODE_ENV === 'production') return null; // never read partner secrets from env in prod
      const v = process.env[ref.slice(4)];
      return v && v.length >= 16 ? v : null;
    }
    return null;
  }
}
