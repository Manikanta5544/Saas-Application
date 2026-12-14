import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { WorkspaceAPI } from '../lib/api';
import { useTitle } from '../ui/useTitle';
import { AuthFrame } from './AuthFrame';

/** A signed-in account with no workspace. Joins by invitation if one matches the confirmed email,
 *  otherwise lets the person start their own workspace. */
export function Onboarding() {
  useTitle('Set up your workspace');
  const { user, refreshUser, signOut } = useAuth();
  const [phase, setPhase] = useState<'checking' | 'choose'>('checking');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const tried = useRef(false);

  const tryInvite = async (manual = false) => {
    try {
      await WorkspaceAPI.acceptInvitation();
      await refreshUser();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/confirm your email/i.test(msg)) setError(msg);
      else if (manual) setNote('No invitation found for this email yet.');
      setPhase('choose');
    }
  };

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    void tryInvite();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await WorkspaceAPI.create(name.trim());
      await refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the workspace.');
      setBusy(false);
    }
  };

  if (phase === 'checking') {
    return (
      <AuthFrame showStory={false}>
        <div role="status" aria-label="Checking for an invitation" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="spinner" style={{ color: 'var(--muted)' }} />
          <span className="fine">Looking for an invitation to {user?.email}</span>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame showStory={false}>
      <div>
        <h2>Set up your workspace</h2>
        <p className="fine" style={{ marginTop: 6 }}>
          {user?.email} is not part of a workspace yet. Start one now, or ask an admin to invite this address.
        </p>
      </div>
      <form onSubmit={create} noValidate>
        <div className="field">
          <label className="label" htmlFor="ws-name">Workspace name</label>
          <input id="ws-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Northwind design team" required />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || name.trim().length < 2}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          Create workspace
        </button>
      </form>
      <div className="divider">or</div>
      <button className="btn btn-secondary btn-block" onClick={() => { setNote(''); void tryInvite(true); }}>
        Check for an invitation again
      </button>
      {note && <p className="fine" role="status">{note}</p>}
      <p className="fine"><button className="linkish" onClick={() => void signOut()}>Sign out</button></p>
    </AuthFrame>
  );
}
