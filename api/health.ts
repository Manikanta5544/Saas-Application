import { route, fail } from './_lib/http.js';
import { anonClient } from './_lib/supabase.js';

// GET /api/health        -> process is up (no database call)
// GET /api/health?deep=1 -> also round-trips to the database; used by the keep-alive job
export default route(['GET'], async (req, res) => {
  const deep = (Array.isArray(req.query.deep) ? req.query.deep[0] : req.query.deep) === '1';
  if (!deep) {
    res.status(200).json({ status: 'ok' });
    return;
  }
  const { error } = await anonClient().rpc('ping');
  if (error) {
    console.error('health_db_failed', error.code ?? 'unknown');
    fail(res, { status: 503, code: 'DB_UNAVAILABLE', message: 'Database unavailable' });
    return;
  }
  res.status(200).json({ status: 'ok', db: 'ok' });
});
