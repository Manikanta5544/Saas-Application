import type { ReactNode } from 'react';
import { Brand } from '../ui/Brand';

const RULES = [
  ['Workspaces are sealed', 'A note written in Acme never shows up in Globex, not even to an admin.'],
  ['Authors own their notes', 'Anyone can read the workspace, only the author edits, and admins can remove any note.'],
  ['Free holds three notes', 'An admin can upgrade the workspace to Pro to lift the limit.'],
];

/** Shared two-column frame for every signed-out screen. */
export function AuthFrame({ children, showStory = true }: { children: ReactNode; showStory?: boolean }) {
  return (
    <div className="auth auth-root" data-single={showStory ? undefined : ''}>
      {showStory && (
        <section className="auth-story">
          <Brand />
          <div className="auth-story-body">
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
          </div>
        </section>
      )}
      <main className="auth-panel">
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}

export function LegalLinks() {
  return (
    <p className="fine">
      <a href="#/terms">Terms</a> and <a href="#/privacy">Privacy</a>
    </p>
  );
}
