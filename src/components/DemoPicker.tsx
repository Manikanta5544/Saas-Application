import { Check, Minus } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { CAPABILITIES, ROLE_LABEL } from '../lib/roles';
import accounts from '../lib/demo-accounts.json';
import type { Role } from '../lib/supabase';

export type DemoAccount = {
  email: string;
  password: string;
  tenant: string;
  role: Role;
  label: string;
  company: string;
};

const ACCOUNTS = accounts as DemoAccount[];
const SWATCH: Record<string, string> = { acme: '#3347d6', globex: '#12806a' };

interface Props {
  open: boolean;
  busyEmail: string | null;
  error: string;
  onClose: () => void;
  onPick: (account: DemoAccount) => void;
  onFill: (account: DemoAccount) => void;
}

export function DemoPicker({ open, busyEmail, error, onClose, onPick, onFill }: Props) {
  const workspaces = [...new Set(ACCOUNTS.map((a) => a.tenant))].map((slug) => ({
    slug,
    name: ACCOUNTS.find((a) => a.tenant === slug)!.company,
    people: ACCOUNTS.filter((a) => a.tenant === slug),
  }));
  const busy = busyEmail !== null;

  return (
    <Dialog open={open} onClose={onClose} labelledBy="demo-title" width={720}>
      <div className="dialog-head">
        <div>
          <h2 id="demo-title">Choose who to sign in as</h2>
          <p>
            Two sandbox workspaces, two roles each. Sign in as an admin, then as a member, to see how access
            changes. The data resets every night.
          </p>
        </div>
        <button className="btn btn-icon" onClick={onClose} aria-label="Close" disabled={busy}>
          ✕
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="personas">
        {workspaces.map((w) => (
          <section key={w.slug} className="workspace" style={{ '--swatch': SWATCH[w.slug] ?? '#3347d6' } as React.CSSProperties}>
            <h3 className="workspace-name">
              <span className="swatch" aria-hidden="true" />
              {w.name}
            </h3>
            {w.people.map((a) => (
              <button
                key={a.email}
                className="persona"
                disabled={busy}
                data-busy={busyEmail === a.email ? '' : undefined}
                onClick={() => onPick(a)}
                aria-label={`Sign in as ${a.label}`}
              >
                <span className="persona-top">
                  <span className="persona-role">{ROLE_LABEL[a.role]}</span>
                  {busyEmail === a.email ? <span className="spinner" role="status" aria-label="Signing in" /> : null}
                </span>
                <ul className="caps">
                  {CAPABILITIES.map((c) => {
                    const allowed = c.roles.includes(a.role);
                    return (
                      <li key={c.id} data-allowed={allowed}>
                        {allowed ? <Check size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
                        <span>
                          {c.label}
                          <span className="sr-only">{allowed ? ' (allowed)' : ' (not allowed)'}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <span className="persona-email">{a.email}</span>
              </button>
            ))}
          </section>
        ))}
      </div>

      <details className="manual">
        <summary>Sign in with a password instead</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Password</th>
              <th scope="col">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ACCOUNTS.map((a) => (
              <tr key={a.email}>
                <td>{a.email}</td>
                <td className="mono">{a.password}</td>
                <td>
                  <button className="btn btn-ghost" style={{ minHeight: 30, padding: '0 10px' }} onClick={() => onFill(a)} disabled={busy}>
                    Fill form
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Dialog>
  );
}
