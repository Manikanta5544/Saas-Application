import { useState } from 'react';
import { AuthService } from '../lib/auth';
import { passwordProblem, PASSWORD_MIN } from '../lib/password';
import { useAuth } from '../contexts/useAuth';
import { AuthFrame } from './AuthFrame';

/** Shown after the user opens a reset-password email. They hold a recovery session, nothing else. */
export function PasswordRecovery() {
  const { finishRecovery, user } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, user?.email);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await AuthService.updatePassword(password);
      finishRecovery();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password.');
      setBusy(false);
    }
  };

  return (
    <AuthFrame showStory={false}>
      <div>
        <h2>Choose a new password</h2>
        <p className="fine" style={{ marginTop: 6 }}>Use {PASSWORD_MIN} or more characters.</p>
      </div>
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label className="label" htmlFor="np">New password</label>
          <input id="np" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !password}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          Save password
        </button>
      </form>
    </AuthFrame>
  );
}
