import { route, fail, bearerToken, readJson } from '../_lib/http.js';
import { userClient } from '../_lib/supabase.js';
import { mapDbError } from '../_lib/errors.js';
import { parseNoteInput, parsePaging } from '../_lib/validation.js';

// GET  /api/notes?limit=&offset=  -> notes of the caller's tenant, newest first
// POST /api/notes {title, content} -> create (owner and tenant come from the session)
export default route(['GET', 'POST'], async (req, res) => {
  const token = bearerToken(req);
  if (!token) return fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
  const db = userClient(token);

  if (req.method === 'GET') {
    const { limit, offset } = parsePaging(req.query);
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
