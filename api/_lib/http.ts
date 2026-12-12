import { randomUUID } from 'node:crypto';
import { loadConfig, type Config } from './config.js';
import type { ApiRequest, ApiResponse, Handler } from './types.js';
import type { ApiFailure } from './errors.js';
import { ValidationError } from './validation.js';

let cached: Config | undefined;
export const config = (): Config => (cached ??= loadConfig());

export function fail(res: ApiResponse, failure: ApiFailure): void {
  if (failure.retryAfter) res.setHeader('Retry-After', failure.retryAfter);
  res.status(failure.status).json({ error: failure.message, code: failure.code });
}

export function bearerToken(req: ApiRequest): string | null {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  const match = value ? /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/.exec(value) : null;
  return match ? match[1] : null;
}

/** Same-origin by default; cross-origin only for origins listed in ALLOWED_ORIGINS. */
export function applyCors(req: ApiRequest, res: ApiResponse, allowed: string[]): void {
  const origin = req.headers.origin;
  const value = Array.isArray(origin) ? origin[0] : origin;
  res.setHeader('Vary', 'Origin');
  if (value && allowed.includes(value)) {
    res.setHeader('Access-Control-Allow-Origin', value);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', 600);
  }
}

export function readJson(req: ApiRequest): unknown {
  try {
    const body = req.body;
    if (typeof body === 'string') return JSON.parse(body);
    return body;
  } catch {
    throw new ValidationError('Request body is not valid JSON');
  }
}

/** Wraps an endpoint with CORS, security headers, method filtering and error handling. */
export function route(methods: string[], handler: Handler): Handler {
  return async (req, res) => {
    const incoming = req.headers['x-request-id'];
    const given = Array.isArray(incoming) ? incoming[0] : incoming;
    const requestId = given && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      applyCors(req, res, config().allowedOrigins);
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      if (!req.method || !methods.includes(req.method)) {
        res.setHeader('Allow', methods.join(', '));
        fail(res, { status: 405, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
        return;
      }
      await handler(req, res);
    } catch (err) {
      if (err instanceof ValidationError) {
        fail(res, { status: 400, code: 'VALIDATION_FAILED', message: err.message });
        return;
      }
      console.error('unhandled_error', JSON.stringify({ requestId, name: err instanceof Error ? err.name : 'unknown' }));
      fail(res, { status: 500, code: 'INTERNAL', message: 'Internal server error' });
    }
  };
}
