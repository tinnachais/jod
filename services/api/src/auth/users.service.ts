import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { Db } from '../db/db.service';
import { Membership, Principal } from './access';

interface UserRow {
  id: string;
  display_name: string | null;
  status: string;
}

/** JOD's user directory: accounts (users), the external identities that sign in to them, and their roles. */
@Injectable()
export class UsersService {
  constructor(private readonly db: Db) {}

  /** The account for an external identity, created on first sign-in (no roles until granted). */
  async findOrCreate(issuer: string, subject: string, name?: string): Promise<UserRow> {
    return this.db.tx(async (c) => {
      const found = (
        await c.query<UserRow>(
          `SELECT u.id, u.display_name, u.status FROM identities i JOIN users u ON u.id = i.user_id
           WHERE i.issuer = $1 AND i.subject = $2`,
          [issuer, subject],
        )
      ).rows[0];
      if (found) {
        // Fill a missing name from the provider; a name set in JOD is never overwritten.
        if (!found.display_name && name) {
          await c.query(`UPDATE users SET display_name = $2 WHERE id = $1`, [found.id, name]);
          found.display_name = name;
        }
        return found;
      }
      const u = (
        await c.query<UserRow>(`INSERT INTO users (display_name) VALUES ($1) RETURNING id, display_name, status`, [name ?? null])
      ).rows[0]!;
      const linked = await c.query(
        `INSERT INTO identities (user_id, issuer, subject) VALUES ($1,$2,$3) ON CONFLICT (issuer, subject) DO NOTHING`,
        [u.id, issuer, subject],
      );
      if (linked.rowCount === 0) throw new Error('identity created concurrently; retry');
      return u;
    });
  }

  /**
   * Active user with server-resolved memberships; unknown or inactive users are refused. For a JOD session,
   * `issuedAt` (seconds) must not predate users.tokens_valid_after (set when the password is reset).
   */
  async principal(userId: string, issuedAt?: number): Promise<Principal> {
    const user = (
      await this.db.query<UserRow & { valid_after: number | null }>(
        `SELECT id, display_name, status, extract(epoch FROM tokens_valid_after)::float8 AS valid_after FROM users WHERE id::text = $1`,
        [userId],
      )
    )[0];
    if (!user) throw ApiError.unauthorized('INVALID_TOKEN', 'Token invalid or expired');
    if (issuedAt !== undefined && user.valid_after !== null && issuedAt < user.valid_after) {
      throw ApiError.unauthorized('SESSION_REVOKED', 'Session ended; sign in again');
    }
    if (user.status !== 'active') throw ApiError.unauthorized('ACCOUNT_DISABLED', 'Account is not active');
    const memberships = await this.db.query<Membership>(
      `SELECT m.id AS "memberId", m.org_id AS "orgId", o.kind AS "orgKind", o.status AS "orgStatus", m.role,
              COALESCE(array_agg(ms.site_id) FILTER (WHERE ms.site_id IS NOT NULL), '{}') AS "siteIds"
       FROM org_members m JOIN organizations o ON o.id = m.org_id
       LEFT JOIN member_sites ms ON ms.member_id = m.id
       WHERE m.user_id = $1 AND m.status = 'active'
       GROUP BY m.id, o.kind, o.status`,
      [user.id],
    );
    return { userId: user.id, displayName: user.display_name, memberships };
  }
}
