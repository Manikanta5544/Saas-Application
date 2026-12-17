import { useEffect, useRef } from 'react';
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
import { useTitle } from '../ui/useTitle';
import { Dialog } from '../ui/Dialog';
import { useState } from 'react';

export function Dashboard() {
  const { user, signOut } = useAuth();
  const { toasts, push, dismiss } = useToasts();
  const [route] = useRoute();
  const first = useRef(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      setHelp(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const current = ['/', '/team', '/activity', '/settings'].includes(route) ? route : '/';
  const label = { '/': 'Notes', '/team': 'Team', '/activity': 'Activity', '/settings': 'Settings' }[current];
  const legal = { '/privacy': 'Privacy notice', '/terms': 'Terms of use' }[route];
  useTitle(legal ?? label ?? 'Notes', legal ? 'NotesApp' : (user?.tenant?.name ?? 'NotesApp'));

  // After a navigation, move focus to the page heading so keyboard and screen-reader users land on the new content.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const h = document.querySelector<HTMLElement>('#main h1');
    h?.setAttribute('tabindex', '-1');
    h?.focus({ preventScroll: true });
  }, [current]);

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

  return (
    <ToastContext.Provider value={push}>
      <div className="tenant-root" data-tenant={tenant?.slug}>
        {tenant?.is_demo && (
          <div className="notice" role="note">
            <p>Demo workspace: data resets every night, so keep anything private out.</p>
          </div>
        )}
        <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); const h = document.querySelector<HTMLElement>('#main h1'); h?.setAttribute('tabindex', '-1'); h?.focus(); }}>Skip to content</a>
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

        <main id="main">
          {current === '/' && <NotesPage />}
          {current === '/team' && <TeamPage />}
          {current === '/activity' && <ActivityPage />}
          {current === '/settings' && <SettingsPage />}
        </main>

        <footer className="foot">
          <button onClick={() => setHelp(true)} aria-keyshortcuts="?">Keyboard shortcuts</button>
          <a href="#/terms">Terms</a>
          <a href="#/privacy">Privacy</a>
        </footer>
        <Dialog open={help} onClose={() => setHelp(false)} labelledBy="help-title" width={400}>
          <div style={{ display: 'grid', gap: 16 }}>
            <h2 id="help-title">Keyboard shortcuts</h2>
            <ul className="shortcuts">
              <li><span>New note</span><kbd className="kbd">N</kbd></li>
              <li><span>Search notes</span><kbd className="kbd">/</kbd></li>
              <li><span>This list</span><kbd className="kbd">?</kbd></li>
              <li><span>Close a dialog</span><kbd className="kbd">Esc</kbd></li>
            </ul>
            <div className="dialog-actions"><button className="btn btn-secondary" onClick={() => setHelp(false)}>Close</button></div>
          </div>
        </Dialog>
        <ToastRegion toasts={toasts} onDismiss={dismiss} />
      </div>
    </ToastContext.Provider>
  );
}
