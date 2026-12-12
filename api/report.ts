import { route, readJson } from './_lib/http.js';
import { ValidationError } from './_lib/validation.js';

// POST /api/report {message, stack?, route?} -> records a browser-side crash in the Vercel logs.
// No vendor, no cookies, no user data: the payload is truncated and nothing is stored.
const cut = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n).replace(/[\r\n]+/g, ' ') : '');

export default route(['POST'], async (req, res) => {
  const body = readJson(req);
  if (typeof body !== 'object' || body === null) throw new ValidationError('Report must be a JSON object');
  const { message, stack, route: where } = body as Record<string, unknown>;
  if (typeof message !== 'string' || message.length === 0) throw new ValidationError('message is required');
  console.error('client_error', JSON.stringify({ message: cut(message, 300), route: cut(where, 100), stack: cut(stack, 1500) }));
  res.status(204).end();
});
