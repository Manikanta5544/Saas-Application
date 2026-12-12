import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { WorkspaceAPI } from '../lib/api';
import type { TenantEvent } from '../lib/supabase';
import { timeAgo } from '../lib/time';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function describe(e: TenantEvent): string {
  const d = e.detail ?? {};
  switch (e.event) {
    case 'member_invited': return `Invited ${str(d.email)} as ${str(d.role)}`;
    case 'invite_revoked': return `Revoked the invitation for ${str(d.email)}`;
    case 'member_joined': return `${str(d.email)} joined as ${str(d.role)}`;
    case 'member_left': return `${str(d.email)} left the workspace`;
    case 'member_removed': return `Removed ${str(d.email)}`;
    case 'role_changed': return `Changed ${str(d.email)} to ${str(d.to)}`;
    case 'workspace_created': return `Created the workspace “${str(d.name)}”`;
    case 'upgraded_to_pro': return 'Upgraded the workspace to Pro';
    case 'upgrade_requested': return 'Requested Pro';
    case 'plan_set': return `Plan set to ${str(d.plan)}`;
    default: return e.event.replace(/_/g, ' ');
  }
}

export function ActivityPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<TenantEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    WorkspaceAPI.activity()
      .then(setEvents)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load activity.'))
      .finally(() => setLoading(false));
  }, []);

  if (user?.profile?.role !== 'admin') {
    return (
      <div className="page">
        <div className="main-head"><h1>Activity</h1></div>
        <p className="callout" role="note">Only workspace admins can see the activity log.</p>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="main-head"><h1>Activity</h1></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="card" aria-label="Recent workspace activity">
        {loading ? (
          <div className="skeleton"><i /><i /></div>
        ) : events.length === 0 ? (
          <p className="fine">Nothing has happened yet. Invitations, role changes and plan changes appear here.</p>
        ) : (
          <ul className="rows">
            {events.map((e) => (
              <li key={e.id} className="row">
                <span>{describe(e)}</span>
                <time className="fine" dateTime={e.created_at} title={new Date(e.created_at).toLocaleString()}>{timeAgo(e.created_at)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
