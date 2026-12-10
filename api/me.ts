import { route, fail, bearerToken } from './_lib/http.js';
import { userClient } from './_lib/supabase.js';
import { mapDbError } from './_lib/errors.js';

// GET /api/me -> the caller's profile and tenant
export default route(['GET'], async (req, res) => {
  const token = bearerToken(req);
  if (!token) return fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
  const db = userClient(token);
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return fail(res, { status: 401, code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token' });
  const { data, error } = await db
    .from('user_profiles')
    .select('id, email, role, tenant:tenants(id, name, slug, subscription_plan, note_limit)')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (error) return fail(res, mapDbError(error));
  if (!data) return fail(res, { status: 404, code: 'PROFILE_NOT_FOUND', message: 'User profile not found' });
  res.status(200).json(data);
});
