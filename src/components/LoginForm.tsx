import { useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { Brand } from '../ui/Brand';
import { DemoPicker, type DemoAccount } from './DemoPicker';

// The demo picker is on by default and can be switched off for a real deployment.
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== 'false';

const RULES = [
  ['Workspaces are sealed', 'A note written in Acme never shows up in Globex, not even to an admin.'],
  ['Authors own their notes', 'Anyone can read the workspace, only the author edits, and admins can remove any note.'],
  ['Free holds three notes', 'An admin can upgrade the workspace to Pro to lift the limit.'],
];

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
    <div className="auth auth-root">
      <section className="auth-story">
        <Brand />
        <div>
          <h1 className="auth-headline">A private notebook for every team.</h1>
          <p className="auth-lede">
            Each workspace keeps its notes to itself. Teammates write, admins manage the plan, and the database
            enforces who can see what.
          </p>
        </div>
        <ul className="rules">
          {RULES.map(([title, text]) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </section>

      <main className="auth-panel">
        <div className="auth-card">
          <div>
            <h2>Sign in</h2>
            <p className="fine" style={{ marginTop: 6 }}>
              Use the email your workspace admin invited.
            </p>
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
              <label className="label" htmlFor="password">
                Password
              </label>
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
          <p className="fine">There is no public sign-up. Workspace admins create accounts.</p>
        </div>
      </main>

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
    </div>
  );
}
