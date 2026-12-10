import { route, fail, bearerToken } from '../../_lib/http.js';
import { userClient } from '../../_lib/supabase.js';
import { mapDbError } from '../../_lib/errors.js';
import { isSlug } from '../../_lib/validation.js';

// POST /api/tenants/:slug/upgrade -> Pro plan. All rules (admin only, own tenant,
// not already Pro, audit entry) live in the upgrade_tenant() database function.
export default route(['POST'], async (req, res) => {
  const token = bearerToken(req);
  if (!token) return fail(res, { status: 401, code: 'AUTH_REQUIRED', message: 'Authentication required' });
  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  if (!isSlug(slug)) return fail(res, { status: 400, code: 'VALIDATION_FAILED', message: 'Invalid tenant slug' });

  const { data, error } = await userClient(token).rpc('upgrade_tenant', { p_slug: slug });
  if (error) return fail(res, mapDbError(error));
  res.status(200).json({ message: 'Tenant upgraded to Pro successfully', tenant: data });
});
