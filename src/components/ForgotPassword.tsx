import { useCallback, useState } from 'react';
import { AuthService } from '../lib/auth';
import { Captcha, CAPTCHA_SITE_KEY } from '../ui/Captcha';
import { useTitle } from '../ui/useTitle';
import { AuthFrame } from './AuthFrame';

export function ForgotPassword() {
  useTitle('Reset password');
  const [email, setEmail] = useState('');
  const [captcha, setCaptcha] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const onToken = useCallback((t: string | undefined) => setCaptcha(t), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await AuthService.requestPasswordReset(email, captcha);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame showStory={false}>
      {done ? (
        <>
          <h2>Check your email</h2>
          <p className="fine">If an account exists for <b>{email}</b>, a reset link is on its way. The link works once.</p>
          <a className="btn btn-secondary btn-block" href="#/">Back to sign in</a>
        </>
      ) : (
        <>
          <div>
            <h2>Reset your password</h2>
            <p className="fine" style={{ marginTop: 6 }}>Enter your email and we will send you a link to choose a new one.</p>
          </div>
          <form onSubmit={submit} noValidate>
            <div className="field">
              <label className="label" htmlFor="fp-email">Email</label>
              <input id="fp-email" className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
            </div>
            <Captcha onToken={onToken} />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy || !email || (!!CAPTCHA_SITE_KEY && !captcha)}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              Send reset link
            </button>
          </form>
          <p className="fine"><a href="#/">Back to sign in</a></p>
        </>
      )}
    </AuthFrame>
  );
}
