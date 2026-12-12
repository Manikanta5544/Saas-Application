import { supabase, type User, type UserProfile, type Tenant } from './supabase';
export type { User, UserProfile, Tenant };

export class AuthService {
  static async signIn(email: string, password: string): Promise<User | null> {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      throw new Error(error.status === 429 ? 'Too many attempts. Please wait a minute.' : 'Invalid email or password');
    }
    return this.getCurrentUser();
  }

  /** Returns true when the project requires email confirmation before the first sign-in. */
  static async signUp(email: string, password: string, captchaToken?: string): Promise<{ needsConfirmation: boolean }> {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.origin, captchaToken },
    });
    if (error) {
      if (error.status === 429) throw new Error('Too many attempts. Please wait a few minutes.');
      if (/password/i.test(error.message)) throw new Error('Choose a stronger password (10 or more characters).');
      throw new Error('We could not create that account. Check the details and try again.');
    }
    return { needsConfirmation: !data.session };
  }

  static async resendConfirmation(email: string): Promise<void> {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    if (error?.status === 429) throw new Error('Please wait a minute before asking for another email.');
  }

  /** Always resolves the same way so the form cannot be used to discover which emails have accounts. */
  static async requestPasswordReset(email: string, captchaToken?: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin, captchaToken });
    if (error?.status === 429) throw new Error('Too many requests. Please wait a few minutes.');
  }

  static async updatePassword(password: string): Promise<void> {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(/same/i.test(error.message) ? 'Choose a password you have not used before.' : 'Could not update the password. Request a new reset link and try again.');
  }

  static async signOutEverywhere(): Promise<void> {
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) throw new Error('Failed to sign out. Please try again.');
  }

  static async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error('Failed to sign out. Please try again.');
  }

  /** Reads the stored session, then the profile and tenant the database lets this user see. */
  static async getCurrentUser(): Promise<User | null> {
    const { data: { session } } = await supabase.auth.getSession();
    const authUser = session?.user;
    if (!authUser) return null;

    const { data, error } = await supabase
      .from('user_profiles')
      .select('*, tenant:tenants(*)')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error || !data) return { id: authUser.id, email: authUser.email ?? '' };
    const { tenant, ...profile } = data as UserProfile & { tenant: Tenant | null };
    return {
      id: authUser.id,
      email: authUser.email ?? profile.email,
      profile: profile as UserProfile,
      tenant: tenant ?? undefined,
    };
  }
}
