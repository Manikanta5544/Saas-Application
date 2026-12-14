import { useCallback, useEffect, useState } from 'react';
import { AuthService } from '../lib/auth';
import { passwordProblem, PASSWORD_MIN } from '../lib/password';
import { Check, MailCheck } from 'lucide-react';
import { PasswordField } from '../ui/PasswordField';
import { useTitle } from '../ui/useTitle';
import { Captcha, CAPTCHA_SITE_KEY } from '../ui/Captcha';
import { AuthFrame, LegalLinks } from './AuthFrame';

export function SignUp() {
  useTitle('Create account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [captcha, setCaptcha] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const onToken = useCallback((t: string | undefined) => setCaptcha(t), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, email);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      const { needsConfirmation } = await AuthService.signUp(email, password, captcha);
      // With confirmation off the session starts immediately and the app moves on by itself.
      if (needsConfirmation) setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) return <CheckEmail email={email} />;

  return (
    <AuthFrame>
      <div>
        <h2>Create your account</h2>
        <p className="fine" style={{ marginTop: 6 }}>
          If a teammate invited you, use the email address they invited. You will join their workspace automatically.
        </p>
      </div>
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label className="label" htmlFor="su-email">Email</label>
          <input id="su-email" className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoFocus required />
        </div>
        <div className="field">
          <div className="field-row">
            <label className="label" htmlFor="su-password">Password</label>
          </div>
          <PasswordField id="su-password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="su-rule" />
          <p id="su-rule" className="rule" data-met={password.length >= PASSWORD_MIN ? '' : undefined}>
            <Check size={14} aria-hidden="true" />
            {password.length >= PASSWORD_MIN ? 'Long enough' : `${Math.max(0, PASSWORD_MIN - password.length)} more characters needed`}
          </p>
        </div>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I agree to the <a href="#/terms">Terms</a> and the <a href="#/privacy">Privacy notice</a>.</span>
        </label>
        <Captcha onToken={onToken} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !email || !password || !agreed || (!!CAPTCHA_SITE_KEY && !captcha)}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          Create account
        </button>
      </form>
      <p className="fine">Already have an account? <a href="#/">Sign in</a></p>
      <LegalLinks />
    </AuthFrame>
  );
}

const COOLDOWN = 45;

function CheckEmail({ email }: { email: string }) {
  useTitle('Check your email');
  const [left, setLeft] = useState(COOLDOWN);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);

  const resend = async () => {
    setNote('');
    try {
      await AuthService.resendConfirmation(email);
      setNote('Sent again.');
      setLeft(COOLDOWN);
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not resend.');
    }
  };

  return (
    <AuthFrame>
      <div className="status-icon" aria-hidden="true"><MailCheck size={26} /></div>
      <div>
        <h2>Check your email</h2>
        <p className="fine" style={{ marginTop: 6 }}>
          We sent a confirmation link to <b>{email}</b>. Open it on this device to finish creating your account.
        </p>
      </div>
      <p className="fine">The email can take a minute. Look in spam if it does not arrive.</p>
      <button className="btn btn-secondary btn-block" onClick={() => void resend()} disabled={left > 0}>
        {left > 0 ? `Send again in ${left}s` : 'Send the email again'}
      </button>
      {note && <p className="fine" role="status">{note}</p>}
      <p className="fine"><a href="#/">Back to sign in</a></p>
    </AuthFrame>
  );
}
