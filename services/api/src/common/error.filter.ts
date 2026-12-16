import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

/** Uniform error body {code,message,requestId,details}; never leaks stack traces or secrets. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = req.requestId ?? 'unknown';
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const r = exception.getResponse();
      const body = typeof r === 'object' && r !== null ? (r as Record<string, unknown>) : {};
      const code = typeof body.code === 'string' ? body.code : defaultCode(status);
      const message = typeof body.code === 'string' && typeof body.message === 'string' ? body.message : defaultMessage(status);
      res.status(status).json({ code, message, requestId, ...(body.details ? { details: body.details } : {}) });
      return;
    }
    // body-parser errors (oversized / malformed body) carry a 4xx `status` but are not HttpExceptions.
    const status = (exception as { status?: unknown })?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json({ code: defaultCode(status), message: defaultMessage(status), requestId });
      return;
    }
    this.log.error(`requestId=${requestId} ${exception instanceof Error ? exception.message : 'unknown error'}`);
    res.status(500).json({ code: 'INTERNAL', message: 'Internal error', requestId });
  }
}

function defaultCode(status: number) {
  return ({ 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 413: 'PAYLOAD_TOO_LARGE', 429: 'RATE_LIMITED' } as Record<number, string>)[status] ?? 'ERROR';
}
function defaultMessage(status: number) {
  return status === 404 ? 'Not found' : status >= 500 ? 'Internal error' : 'Request rejected';
}
