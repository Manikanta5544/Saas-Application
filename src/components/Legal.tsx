import { Brand } from '../ui/Brand';
import { useTitle } from '../ui/useTitle';

const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || '';

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  useTitle(title);
  return (
    <div className="auth-root legal">
      <header className="legal-bar"><a href="#/" aria-label="Back to the app"><Brand /></a></header>
      <main className="legal-body">
        <h1>{title}</h1>
        <p className="fine">Template text. Have it reviewed by a qualified person before you rely on it or run this for real customers.</p>
        {children}
        {CONTACT && <p>Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a></p>}
      </main>
    </div>
  );
}

export function Privacy() {
  return (
    <Shell title="Privacy notice">
      <h2>What we store</h2>
      <p>Your email address, a salted password hash managed by Supabase Auth, your workspace membership and role, the notes you write, and a log of workspace events such as invitations and plan changes.</p>
      <h2>Who can see it</h2>
      <p>People in your workspace can read notes shared with the workspace. Notes marked “Only me” are visible to their author alone. Workspace admins see the member list and the activity log. Other workspaces never see your data.</p>
      <h2>Where it lives</h2>
      <p>Data is stored with Supabase and served through Vercel. Sign-in emails are sent by the email provider configured by the operator.</p>
      <h2>Your choices</h2>
      <p>In Settings you can export your data as JSON, sign out of every device, and delete your account. Deleting removes your sign-in and your notes. Backups taken before the deletion are discarded on their normal retention schedule.</p>
      <h2>Cookies</h2>
      <p>The app keeps your session in your browser’s local storage. It sets no advertising or analytics cookies.</p>
    </Shell>
  );
}

export function Terms() {
  return (
    <Shell title="Terms of use">
      <h2>The service</h2>
      <p>This is a notes workspace provided as is, on free infrastructure, without an uptime guarantee. Do not store anything you cannot afford to lose; export your data regularly.</p>
      <h2>Acceptable use</h2>
      <p>Do not use the service to store unlawful content, to attack it or other users, or to evade the plan limits.</p>
      <h2>Plans</h2>
      <p>The Free plan holds a fixed number of notes and seats. Pro is arranged with the operator; there is no automatic billing.</p>
      <h2>Demo workspaces</h2>
      <p>Demo accounts are public. Their data is reset every night and must not contain anything private.</p>
      <h2>Ending your use</h2>
      <p>You can delete your account at any time from Settings. The operator may suspend accounts that break these terms.</p>
    </Shell>
  );
}
