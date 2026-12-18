import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { LINE_ISSUER, LineLogin } from './line-login';
import { SessionTokens } from './session-tokens';
import { UsersService } from './users.service';

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

/** Sign-in: an external proof of identity in, a JOD session token out. */
@Controller('auth')
export class AuthController {
  private readonly log = new Logger('Auth');

  constructor(
    private readonly line: LineLogin,
    private readonly sessions: SessionTokens,
    private readonly users: UsersService,
  ) {}

  /** LINE Login: the portal's callback passes the authorization code with its PKCE verifier and nonce. */
  @Post('line')
  @HttpCode(200)
  async signInWithLine(@Body() body: Record<string, unknown>) {
    if (!this.line.enabled || !this.sessions.enabled) throw ApiError.notFound('LINE sign-in is not enabled');
    const code = str(body?.code, 512);
    const codeVerifier = str(body?.codeVerifier, 128);
    const redirectUri = str(body?.redirectUri, 512);
    const nonce = str(body?.nonce, 128);
    if (!code || !codeVerifier || !redirectUri || !nonce) {
      throw ApiError.badRequest('VALIDATION_FAILED', 'code, codeVerifier, redirectUri and nonce are required');
    }
    if (!this.line.allowsRedirect(redirectUri)) throw ApiError.badRequest('REDIRECT_NOT_ALLOWED', 'redirectUri is not registered');

    let who;
    try {
      who = await this.line.exchange(code, codeVerifier, redirectUri, nonce);
    } catch (e) {
      this.log.warn(`LINE sign-in refused: ${(e as Error).message}`);
      throw ApiError.unauthorized('SIGN_IN_FAILED', 'LINE sign-in could not be verified');
    }
    const user = await this.users.findOrCreate(LINE_ISSUER, who.subject, who.name);
    if (user.status !== 'active') throw ApiError.unauthorized('ACCOUNT_DISABLED', 'Account is not active');
    const s = await this.sessions.issue(user.id);
    return { accessToken: s.token, expiresAt: s.expiresAt.toISOString(), user: { id: user.id, displayName: user.display_name } };
  }
}
