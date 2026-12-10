import type { ApiRequest, ApiResponse } from '../api/_lib/types.js';

export interface Captured {
  status: number;
  body: unknown;
  headers: Record<string, unknown>;
}

export function makeReq(over: Partial<ApiRequest> = {}): ApiRequest {
  return { method: 'GET', headers: {}, query: {}, ...over };
}

export function makeRes(): { res: ApiResponse; out: Captured } {
  const out: Captured = { status: 200, body: undefined, headers: {} };
  const res: ApiResponse = {
    status(code) { out.status = code; return res; },
    json(body) { out.body = body; return res; },
    send(body) { out.body = body; return res; },
    end() { return res; },
    setHeader(name, value) { out.headers[name.toLowerCase()] = value; return res; },
  };
  return { res, out };
}

/** A chainable stand-in for a supabase-js query builder that resolves to `result`. */
export function queryResult(result: { data?: unknown; error?: unknown }) {
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'order', 'range']) q[m] = chain;
  q.single = () => Promise.resolve(result);
  q.maybeSingle = () => Promise.resolve(result);
  q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return q;
}
