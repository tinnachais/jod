import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Correlation id for logs and error bodies. Client-supplied ids are accepted only if well-formed. */
export function requestId(req: Request & { requestId?: string }, res: Response, next: NextFunction) {
  const given = req.header('x-request-id');
  req.requestId = given && /^[A-Za-z0-9-]{8,64}$/.test(given) ? given : randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
}
