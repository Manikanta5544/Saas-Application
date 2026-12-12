import { useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { AuthFrame, LegalLinks } from './AuthFrame';
import { DemoPicker, type DemoAccount } from './DemoPicker';

// The demo picker is on by default and can be switched off for a real deployment.
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== 'false';

export function LoginForm() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || loading) return;
    setLoading(true);
    setError('');
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
      setLoading(false);
    }
  };

  const pick = async (account: DemoAccount) => {
    setBusyEmail(account.email);
    setPickerError('');
    try {
      await signIn(account.email, account.password);
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
      setBusyEmail(null);
    }
  };

  const fill = (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setPickerOpen(false);
  };

  return (
    <AuthFrame>
          <div>
            <h2>Sign in</h2>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label className="label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
              />
            </div>
            <div className="field">
              <div className="field-row">
                <label className="label" htmlFor="password">
                  Password
                </label>
                <a className="fine" href="#/forgot">Forgot password?</a>
              </div>
              <input
                id="password"
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={loading || !email || !password}>
              {loading ? <span className="spinner" aria-hidden="true" /> : null}
              {loading ? 'Signing in' : 'Sign in'}
            </button>
          </form>

          {DEMO_MODE && (
            <>
              <div className="divider">or</div>
              <button className="btn btn-secondary btn-block" type="button" onClick={() => setPickerOpen(true)}>
                Explore with a demo account
              </button>
            </>
          )}
          <p className="fine">
            New here? <a href="#/signup">Create an account</a>. Invited by a teammate? Sign up with the invited email.
          </p>
          <LegalLinks />

      {DEMO_MODE && (
        <DemoPicker
          open={pickerOpen}
          busyEmail={busyEmail}
          error={pickerError}
          onClose={() => !busyEmail && setPickerOpen(false)}
          onPick={pick}
          onFill={fill}
        />
      )}
    </AuthFrame>
  );
}
