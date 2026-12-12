import { LogOut } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import { ROLE_LABEL } from '../lib/roles';
import { useRoute } from '../lib/route';
import { Brand } from '../ui/Brand';
import { ToastRegion } from '../ui/Toasts';
import { useToasts } from '../ui/useToasts';
import { ToastContext } from '../ui/toast-context';
import { NotesPage } from './NotesPage';
import { TeamPage } from './TeamPage';
import { ActivityPage } from './ActivityPage';
import { SettingsPage } from './SettingsPage';
import { Privacy, Terms } from './Legal';

export function Dashboard() {
  const { user, signOut } = useAuth();
  const { toasts, push, dismiss } = useToasts();
  const [route] = useRoute();
  if (!user) return null;

  if (route === '/privacy') return <Privacy />;
  if (route === '/terms') return <Terms />;

  const role = user.profile?.role ?? 'member';
  const tenant = user.tenant;
  const isFree = tenant?.subscription_plan !== 'pro';
  const links = [
    { to: '/', label: 'Notes' },
    { to: '/team', label: 'Team' },
    ...(role === 'admin' ? [{ to: '/activity', label: 'Activity' }] : []),
    { to: '/settings', label: 'Settings' },
  ];
  const current = links.some((l) => l.to === route) ? route : '/';

  return (
    <ToastContext.Provider value={push}>
      <div className="tenant-root" data-tenant={tenant?.slug}>
        {tenant?.is_demo && (
          <div className="notice" role="note">
            <p>Demo workspace: data resets every night, so keep anything private out.</p>
          </div>
        )}
        <header className="app-bar">
          <div className="app-bar-inner">
            <div className="bar-left">
              <Brand />
              <div className="workspace-chip">
                <span className="swatch" aria-hidden="true" />
                <b>{tenant?.name}</b>
                <span className="plan-tag" data-plan={isFree ? 'free' : 'pro'}>{isFree ? 'Free' : 'Pro'}</span>
              </div>
            </div>
            <div className="bar-right">
              <div className="who">
                <span className="who-text"><span>{user.email}</span><span>{ROLE_LABEL[role]}</span></span>
              </div>
              <button className="btn btn-secondary" onClick={() => void signOut()} aria-label="Sign out">
                <LogOut size={16} aria-hidden="true" />
                <span className="hide-sm">Sign out</span>
              </button>
            </div>
          </div>
          <nav className="nav" aria-label="Main">
            <div className="nav-inner">
              {links.map((l) => (
                <a key={l.to} href={`#${l.to}`} aria-current={current === l.to ? 'page' : undefined}>{l.label}</a>
              ))}
            </div>
          </nav>
        </header>

        {current === '/' && <NotesPage />}
        {current === '/team' && <TeamPage />}
        {current === '/activity' && <ActivityPage />}
        {current === '/settings' && <SettingsPage />}

        <ToastRegion toasts={toasts} onDismiss={dismiss} />
      </div>
    </ToastContext.Provider>
  );
}
