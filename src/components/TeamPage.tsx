import { useCallback, useEffect, useState } from 'react';
import { Copy, Mail, X } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import { TeamAPI, TenantsAPI } from '../lib/api';
import type { Invite, Role, Usage, UserProfile } from '../lib/supabase';
import { ROLE_LABEL } from '../lib/roles';
import { timeAgo } from '../lib/time';
import { useToast } from '../ui/toast-context';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from './ConfirmDialog';

export function TeamPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [removing, setRemoving] = useState<UserProfile | null>(null);

  const isAdmin = user?.profile?.role === 'admin';
  const tenant = user?.tenant;
  const demo = !!tenant?.is_demo;

  const load = useCallback(async () => {
    try {
      setError('');
      const [m, i, u] = await Promise.all([TeamAPI.members(), isAdmin ? TeamAPI.invites() : Promise.resolve([]), TenantsAPI.usage()]);
      setMembers(m);
      setInvites(i);
      setUsage(u);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the team.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);

  if (!user) return null;

  const run = async (fn: () => Promise<void>, done: string) => {
    try {
      await fn();
      await load();
      toast(done);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Something went wrong.', { kind: 'error' });
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      await TeamAPI.invite(email.trim(), role);
      setEmail('');
      await load();
      toast('Invitation created. Send them the link.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not invite.');
    } finally {
      setBusy(false);
    }
  };

  const link = window.location.origin;
  const message = (to: string) =>
    `You have been invited to ${tenant?.name} on NotesApp. Create an account with this email address (${to}) and you will join automatically: ${link}/#/signup`;
  const copy = async (to: string) => {
    try {
      await navigator.clipboard.writeText(message(to));
      toast('Invitation text copied.');
    } catch {
      toast('Copy is blocked in this browser.', { kind: 'error' });
    }
  };

  const seatsFull = usage ? usage.members + usage.pending_invites >= usage.member_limit : false;
  const admins = members.filter((m) => m.role === 'admin').length;

  return (
    <div className="page wide">
      <div className="page-head">
        <div className="main-head">
          <h1>Team</h1>
        </div>
      </div>
      <div className="page-main">

      {demo && <p className="callout" role="note">Demo workspaces are read-only here. Sign up with your own email to manage a real team.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="card" aria-labelledby="members-h">
        <h2 id="members-h" className="card-title">Members</h2>
        {loading ? (
          <div className="skeleton"><i /><i /></div>
        ) : (
          <ul className="rows">
            {members.map((m) => {
              const me = m.id === user.id;
              const lastAdmin = m.role === 'admin' && admins <= 1;
              return (
                <li key={m.id} className="row">
                  <Avatar name={m.email} me={me} />
                  <div className="row-main">
                    <b>{m.email}{me && <span className="you"> (you)</span>}</b>
                    <span className="fine">Joined {timeAgo(m.created_at)}</span>
                  </div>
                  {isAdmin && !demo ? (
                    <div className="row-actions">
                      <label className="sr-only" htmlFor={`role-${m.id}`}>Role for {m.email}</label>
                      <select
                        id={`role-${m.id}`}
                        className="input select"
                        value={m.role}
                        disabled={lastAdmin}
                        title={lastAdmin ? 'A workspace needs at least one admin' : undefined}
                        onChange={(e) => void run(() => TeamAPI.setRole(m.id, e.target.value as Role), 'Role updated.')}
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                      {!me && (
                        <button className="btn btn-icon" data-danger aria-label={`Remove ${m.email}`} onClick={() => setRemoving(m)}>
                          <X size={17} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="tag">{ROLE_LABEL[m.role]}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isAdmin && !demo && (
        <>
          <section className="card" aria-labelledby="invite-h">
            <h2 id="invite-h" className="card-title">Invite someone</h2>
            <p className="fine">
              They create an account with this exact email address and join on their first sign-in. Invitations expire after 7 days.
              {tenant?.subscription_plan === 'free' && ' The Free plan has 5 seats.'}
            </p>
            <form onSubmit={invite} className="invite-form" noValidate>
              <div className="field grow">
                <label className="label" htmlFor="inv-email">Email</label>
                <input id="inv-email" className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" required />
              </div>
              <div className="field">
                <label className="label" htmlFor="inv-role">Role</label>
                <select id="inv-role" className="input select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button className="btn btn-primary" type="submit" disabled={busy || !email || seatsFull}>
                {busy ? <span className="spinner" aria-hidden="true" /> : null}
                Create invitation
              </button>
            </form>
            {seatsFull && <p className="fine" role="status">All seats are in use. Remove a member or revoke an invitation first.</p>}
            {formError && <p className="form-error" role="alert">{formError}</p>}
          </section>

          <section className="card" aria-labelledby="pending-h">
            <h2 id="pending-h" className="card-title">Pending invitations</h2>
            {invites.length === 0 ? (
              <p className="fine">No open invitations.</p>
            ) : (
              <ul className="rows">
                {invites.map((i) => (
                  <li key={i.id} className="row">
                    <div className="row-main">
                      <b>{i.email}</b>
                      <span className="fine">{ROLE_LABEL[i.role]}, expires {new Date(i.expires_at).toLocaleDateString()}</span>
                    </div>
                    <div className="row-actions">
                      <button className="btn btn-icon" aria-label={`Copy invitation text for ${i.email}`} onClick={() => void copy(i.email)}><Copy size={17} aria-hidden="true" /></button>
                      <a
                        className="btn btn-icon"
                        aria-label={`Email an invitation to ${i.email}`}
                        href={`mailto:${i.email}?subject=${encodeURIComponent(`Join ${tenant?.name} on NotesApp`)}&body=${encodeURIComponent(message(i.email))}`}
                      >
                        <Mail size={17} aria-hidden="true" />
                      </a>
                      <button className="btn btn-icon" data-danger aria-label={`Revoke invitation for ${i.email}`} onClick={() => void run(() => TeamAPI.revokeInvite(i.id), 'Invitation revoked.')}>
                        <X size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      </div>

      <aside className="page-rail" aria-label="Seats">
        <section className="panel">
          <h2>Seats</h2>
          {usage ? (
            <>
              <div className="usage"><b>{usage.members + usage.pending_invites}</b><span>of {usage.member_limit} in use</span></div>
              <div className="meter" aria-hidden="true">
                {Array.from({ length: usage.member_limit }, (_, i) => (
                  <i key={i} data-on={i < usage.members ? '' : undefined} data-pending={i >= usage.members && i < usage.members + usage.pending_invites ? '' : undefined} />
                ))}
              </div>
              <p className="panel-note">{usage.members} {usage.members === 1 ? 'person' : 'people'}{usage.pending_invites > 0 ? `, ${usage.pending_invites} invited` : ''}.</p>
              {tenant?.subscription_plan === 'free' && <p className="panel-note">Pro raises the limit to 25 seats.</p>}
            </>
          ) : (
            <div className="skeleton"><i /><i /></div>
          )}
        </section>
      </aside>

      <ConfirmDialog
        open={removing !== null}
        title="Remove this person?"
        body={removing ? `${removing.email} loses access to ${tenant?.name} immediately, and their private notes are deleted. Notes shared with the workspace stay.` : ''}
        confirmLabel="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          await TeamAPI.remove(removing.id);
          setRemoving(null);
          await load();
          toast('Member removed.');
        }}
      />
    </div>
  );
}
