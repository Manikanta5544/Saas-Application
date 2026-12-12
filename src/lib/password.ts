export const PASSWORD_MIN = 10;

/** Returns a plain-language problem, or '' when the password is acceptable.
 *  Supabase enforces its own policy server-side; this only gives quicker feedback. */
export function passwordProblem(password: string, email = ''): string {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  const local = email.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return 'Do not include your email name in the password.';
  if (/^(.)\1+$/.test(password)) return 'Choose something less repetitive.';
  return '';
}
