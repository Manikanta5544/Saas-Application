import { route, fail, bearerToken, readJson } from '../_lib/http.js';
import { userClient } from '../_lib/supabase.js';
import { mapDbError } from '../_lib/errors.js';
import { isUuid, parseNoteInput } from '../_lib/validation.js';

const NOT_FOUND = { status: 404, code: 'NOT_FOUND', message: 'Note not found' };

// Row level security hides other tenants' notes, so a foreign id is simply a 404.
export default route(['GET', 'PUT', 'DELETE'], async (req, res) => {
  const token = bearerToken(req);
  if (!token) return fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!isUuid(id)) return fail(res, NOT_FOUND);
  const db = userClient(token);

  if (req.method === 'GET') {
    const { data, error } = await db.from('notes').select('*').eq('id', id).maybeSingle();
    if (error) return fail(res, mapDbError(error));
    if (!data) return fail(res, NOT_FOUND);
    res.status(200).json(data);
    return;
  }

  if (req.method === 'PUT') {
    const input = parseNoteInput(readJson(req));
    const { data, error } = await db.from('notes').update(input).eq('id', id).select().maybeSingle();
    if (error) return fail(res, mapDbError(error));
    if (!data) return fail(res, { ...NOT_FOUND, message: 'Note not found or not yours to edit' });
    res.status(200).json(data);
    return;
  }

  const { data, error } = await db.from('notes').delete().eq('id', id).select('id');
  if (error) return fail(res, mapDbError(error));
  if (!data || data.length === 0) return fail(res, { ...NOT_FOUND, message: 'Note not found or not yours to delete' });
  res.status(200).json({ message: 'Note deleted successfully' });
});
