import { route, fail } from './_lib/http.js';
import { timingSafeEqual } from 'node:crypto';
import { anonClient } from './_lib/supabase.js';

// GET /api/health        -> process is up (no database call)
// GET /api/health?deep=1 -> also round-trips to the database; used by the keep-alive job
export default route(['GET'], async (req, res) => {
  const deep = (Array.isArray(req.query.deep) ? req.query.deep[0] : req.query.deep) === '1';
  if (!deep) {
    res.status(200).json({ status: 'ok' });
    return;
  }
  // The deep check touches the database, so when HEALTH_TOKEN is set only the keep-alive job may call it.
  const expected = process.env.HEALTH_TOKEN;
  if (expected) {
    const sent = req.headers['x-health-token'];
    const value = Array.isArray(sent) ? sent[0] : sent;
    const a = Buffer.from(value ?? '');
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
      return;
    }
  }
  const { error } = await anonClient().rpc('ping');
  if (error) {
    console.error('health_db_failed', error.code ?? 'unknown');
    fail(res, { status: 503, code: 'DB_UNAVAILABLE', message: 'Database unavailable' });
    return;
  }
  res.status(200).json({ status: 'ok', db: 'ok' });
});
