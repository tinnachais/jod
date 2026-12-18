import { Injectable, Logger } from '@nestjs/common';
import { localThai } from './phone';

/**
 * Outgoing SMS. SMS_PROVIDER selects the channel:
 *   thaibulksms   ThaiBulkSMS API v2 (THAIBULKSMS_API_KEY, THAIBULKSMS_API_SECRET, optional THAIBULKSMS_SENDER)
 *   log           writes the message to the API log instead of sending (testing only; anyone with log access sees codes)
 *   unset         no SMS: sign-up and password reset answer 503
 */
@Injectable()
export class SmsSender {
  private readonly log = new Logger('SMS');
  readonly provider: 'thaibulksms' | 'log' | null;

  constructor() {
    const p = process.env.SMS_PROVIDER;
    if (p === 'thaibulksms') {
      if (!process.env.THAIBULKSMS_API_KEY || !process.env.THAIBULKSMS_API_SECRET) {
        throw new Error('SMS_PROVIDER=thaibulksms needs THAIBULKSMS_API_KEY and THAIBULKSMS_API_SECRET');
      }
      this.provider = 'thaibulksms';
    } else if (p === 'log') {
      this.provider = 'log';
      this.log.warn('SMS_PROVIDER=log: one-time codes are written to this log, not sent');
    } else {
      this.provider = null;
    }
  }

  get enabled() {
    return this.provider !== null;
  }

  async send(phoneE164: string, message: string): Promise<void> {
    if (this.provider === 'log') {
      this.log.log(`to ${localThai(phoneE164)}: ${message}`);
      return;
    }
    if (this.provider !== 'thaibulksms') throw new Error('SMS is not configured');
    const auth = Buffer.from(`${process.env.THAIBULKSMS_API_KEY}:${process.env.THAIBULKSMS_API_SECRET}`).toString('base64');
    const form = new URLSearchParams({ msisdn: localThai(phoneE164), message });
    if (process.env.THAIBULKSMS_SENDER) form.set('sender', process.env.THAIBULKSMS_SENDER);
    const res = await fetch('https://api-v2.thaibulksms.com/sms', {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      throw new Error(`ThaiBulkSMS ${res.status}: ${body}`);
    }
  }
}
