import { useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { WorkspaceAPI } from '../lib/api';
import { useToast } from '../ui/toast-context';
import { Dialog } from '../ui/Dialog';
import { getTheme, setTheme, type Theme } from '../lib/theme';

export function SettingsPage() {
  const { user, signOutEverywhere, signOut } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<'' | 'export' | 'all'>('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const demo = !!user?.tenant?.is_demo;
  if (!user) return null;

  const exportData = async () => {
    setBusy('export');
    try {
      const data = await WorkspaceAPI.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: `notesapp-export-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed.', { kind: 'error' });
    } finally {
      setBusy('');
    }
  };

  const everywhere = async () => {
    setBusy('all');
    try {
      await signOutEverywhere();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not sign out.', { kind: 'error' });
      setBusy('');
    }
  };

  return (
    <div className="page">
      <div className="main-head"><h1>Settings</h1></div>
      <section className="card" aria-labelledby="acct-h">
        <h2 id="acct-h" className="card-title">Account</h2>
        <dl className="facts">
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Workspace</dt><dd>{user.tenant?.name}</dd></div>
          <div><dt>Role</dt><dd>{user.profile?.role === 'admin' ? 'Admin' : 'Member'}</dd></div>
        </dl>
      </section>

      <section className="card" aria-labelledby="look-h">
        <h2 id="look-h" className="card-title">Appearance</h2>
        <fieldset className="segmented" style={{ margin: 0 }} aria-label="Theme">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <label key={t}>
              <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => { setTheme(t); setThemeState(t); }} />
              <span>{t === 'system' ? 'Match device' : t === 'light' ? 'Light' : 'Dark'}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="card" aria-labelledby="sec-h">
        <h2 id="sec-h" className="card-title">Sessions</h2>
        <p className="fine">Signing out everywhere ends every session on every device, including this one.</p>
        <div><button className="btn btn-secondary" onClick={() => void everywhere()} disabled={busy !== ''}>Sign out everywhere</button></div>
        <div><button className="btn btn-ghost" onClick={() => void signOut()}>Sign out of this device</button></div>
      </section>

      <section className="card" aria-labelledby="data-h">
        <h2 id="data-h" className="card-title">Your data</h2>
        <p className="fine">Download your profile and every note you wrote as JSON.</p>
        <div><button className="btn btn-secondary" onClick={() => void exportData()} disabled={busy !== ''}>Export my data</button></div>
        <p className="fine"><a href="#/privacy">Privacy notice</a> and <a href="#/terms">Terms</a></p>
      </section>

      <section className="card danger-zone" aria-labelledby="del-h">
        <h2 id="del-h" className="card-title">Delete account</h2>
        <p className="fine">
          This removes your sign-in and your notes permanently. If you are the last person in the workspace, the workspace is deleted too.
        </p>
        {demo ? (
          <p className="fine">Demo accounts cannot be deleted.</p>
        ) : (
          <div><button className="btn btn-danger" onClick={() => setDeleteOpen(true)}>Delete my account</button></div>
        )}
      </section>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} labelledBy="del-title" width={460}>
        <DeleteForm email={user.email} onClose={() => setDeleteOpen(false)} />
      </Dialog>
    </div>
  );
}

function DeleteForm({ email, onClose }: { email: string; onClose: () => void }) {
  const { signOut } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ok = typed.trim().toLowerCase() === email.toLowerCase();

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      await WorkspaceAPI.deleteAccount();
      await signOut().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the account.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={run} style={{ display: 'grid', gap: 18 }}>
      <div className="dialog-head">
        <div>
          <h2 id="del-title">Delete your account?</h2>
          <p>This cannot be undone. Type <b>{email}</b> to confirm.</p>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="del-confirm">Your email</label>
        <input id="del-confirm" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-danger" disabled={!ok || busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          Delete account
        </button>
      </div>
    </form>
  );
}
