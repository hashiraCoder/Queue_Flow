import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9_.-]{8,128}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId =
    incoming && SAFE_REQUEST_ID_RE.test(incoming) ? incoming : `req_${crypto.randomUUID()}`;

  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
