import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { AccountsService } from './accounts.service';
import { LINE_ISSUER, LineLogin } from './line-login';
import { SessionTokens } from './session-tokens';
import { UsersService } from './users.service';

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

/** Sign-up and sign-in. Every route ends in a JOD session token (decisions D20, D21). */
@Controller('auth')
export class AuthController {
  private readonly log = new Logger('Auth');

  constructor(
    private readonly line: LineLogin,
    private readonly sessions: SessionTokens,
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
  ) {}

  /** Sign-up: creates the account and texts a code to the mobile number. No session until the number is verified. */
  @Post('register')
  @HttpCode(202)
  register(@Body() b: Record<string, unknown>) {
    return this.accounts.register({ email: b?.email, password: b?.password, displayName: b?.displayName, phone: b?.phone });
  }

  /** Finishes sign-up with the SMS code; returns a session. */
  @Post('verify-phone')
  @HttpCode(200)
  verifyPhone(@Body() b: Record<string, unknown>) {
    return this.accounts.verifyPhone(b?.verificationId, b?.code);
  }

  /** E-mail + password. Returns { session } or, for an unfinished sign-up, { verification } (a new code was sent). */
  @Post('login')
  @HttpCode(200)
  login(@Body() b: Record<string, unknown>) {
    return this.accounts.login(b?.email, b?.password);
  }

  @Post('otp/resend')
  @HttpCode(202)
  resend(@Body() b: Record<string, unknown>) {
    return this.accounts.resend(b?.verificationId);
  }

  /** Texts a reset code to the account's verified number (same answer whether or not the account exists). */
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body() b: Record<string, unknown>) {
    return this.accounts.forgotPassword(b?.email);
  }

  /** Sets a new password with the SMS code; ends all earlier sessions and returns a new one. */
  @Post('password/reset')
  @HttpCode(200)
  reset(@Body() b: Record<string, unknown>) {
    return this.accounts.resetPassword(b?.verificationId, b?.code, b?.newPassword);
  }

  /** LINE Login (not used on jod.guru; enabled only when LINE_* is set): the portal's callback passes the authorization code with its PKCE verifier and nonce. */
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
