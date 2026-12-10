import { route, fail, readJson } from '../_lib/http.js';
import { anonClient, userClient } from '../_lib/supabase.js';
import { parseCredentials } from '../_lib/validation.js';

// POST /api/auth/login {email, password} -> {access_token, ..., user, tenant}
// For API clients and scripts. The web app signs in with supabase-js directly.
export default route(['POST'], async (req, res) => {
  const { email, password } = parseCredentials(readJson(req));
  const { data, error } = await anonClient().auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    if (error?.status === 429) {
      fail(res, { status: 429, code: 'RATE_LIMITED', message: 'Too many attempts, try again later', retryAfter: 60 });
      return;
    }
    // Same answer for unknown user and wrong password.
    fail(res, { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    return;
  }
  const { access_token, refresh_token, expires_in, token_type } = data.session;
  const { data: profile } = await userClient(access_token)
    .from('user_profiles')
    .select('role, tenant:tenants(id, name, slug, subscription_plan, note_limit)')
    .eq('id', data.user.id)
    .maybeSingle();
  res.status(200).json({
    access_token, refresh_token, expires_in, token_type,
    user: { id: data.user.id, email: data.user.email, role: profile?.role ?? null, tenant: profile?.tenant ?? null },
  });
});
