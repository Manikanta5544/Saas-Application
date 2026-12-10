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
