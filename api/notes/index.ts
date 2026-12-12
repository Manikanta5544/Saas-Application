import { route, fail, bearerToken, readJson } from '../_lib/http.js';
import { userClient } from '../_lib/supabase.js';
import { mapDbError } from '../_lib/errors.js';
import { parseNoteInput, parsePaging } from '../_lib/validation.js';

// GET  /api/notes?q=&limit=&offset=  -> notes of the caller's tenant, newest first
// POST /api/notes {title, content, visibility?} -> create (owner and tenant come from the session)
export default route(['GET', 'POST'], async (req, res) => {
  const token = bearerToken(req);
  if (!token) return fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
  const db = userClient(token);

  if (req.method === 'GET') {
    const { limit, offset } = parsePaging(req.query);
    const q = Array.isArray(req.query.q) ? req.query.q[0] : req.query.q;
    if (q) {
      if (q.length > 200) return fail(res, { status: 400, code: 'VALIDATION_FAILED', message: 'Query is too long' });
      const found = await db.rpc('search_notes', { p_query: q, p_limit: limit, p_offset: offset });
      if (found.error) return fail(res, mapDbError(found.error));
      res.status(200).json((found.data ?? []).map((row: Record<string, unknown>) => { const note = { ...row }; delete note.total; return note; }));
      return;
    }
    const { data, error } = await db
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) return fail(res, mapDbError(error));
    res.status(200).json(data);
    return;
  }

  const input = parseNoteInput(readJson(req));
  const { data, error } = await db.from('notes').insert(input).select().single();
  if (error) return fail(res, mapDbError(error));
  res.status(201).json(data);
});
