import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, LogOut, Minus, Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import { NotesAPI, TenantsAPI } from '../lib/api';
import type { Note } from '../lib/supabase';
import { CAPABILITIES, ROLE_LABEL } from '../lib/roles';
import { Brand } from '../ui/Brand';
import { ToastRegion } from '../ui/Toasts';
import { useToasts } from '../ui/useToasts';
import { NotesList } from './NotesList';
import { NoteDialog } from './NoteDialog';
import { ConfirmDialog } from './ConfirmDialog';

// Search only earns its space once the list is long enough to need it.
const SEARCH_FROM = 5;

type NoteDialogState = { note: Note | null } | null;

export function Dashboard() {
  const { user, signOut, refreshUser } = useAuth();
  const { toasts, push } = useToasts();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [noteDialog, setNoteDialog] = useState<NoteDialogState>(null);
  const [toDelete, setToDelete] = useState<Note | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const loadNotes = useCallback(async () => {
    try {
      setLoadError('');
      setNotes(await NotesAPI.getNotes());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load notes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.title.toLowerCase().includes(q) || (n.content ?? '').toLowerCase().includes(q));
  }, [notes, query]);

  if (!user) return null;

  const role = user.profile?.role ?? 'member';
  const isAdmin = role === 'admin';
  const tenant = user.tenant;
  const isFree = tenant?.subscription_plan !== 'pro';
  const limit = tenant?.note_limit ?? 3;
  const isFull = isFree && notes.length >= limit;
  const used = Math.min(notes.length, limit);

  const saveNote = async (title: string, content: string) => {
    const editing = noteDialog?.note;
    if (editing) await NotesAPI.updateNote(editing.id, title, content);
    else await NotesAPI.createNote(title, content);
    await loadNotes();
    setNoteDialog(null);
    push(editing ? 'Changes saved.' : 'Note created.');
  };

  const deleteNote = async () => {
    if (!toDelete) return;
    await NotesAPI.deleteNote(toDelete.id);
    await loadNotes();
    setToDelete(null);
    push('Note deleted.');
  };

  const upgrade = async () => {
    if (!tenant) return;
    await TenantsAPI.upgradeTenant(tenant.slug);
    await refreshUser();
    setUpgradeOpen(false);
    push(`${tenant.name} is now on Pro.`);
  };

  return (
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
              <span className="who-text">
                <span>{user.email}</span>
                <span>{ROLE_LABEL[role]}</span>
              </span>
            </div>
            <button className="btn btn-secondary" onClick={() => void signOut()} aria-label="Sign out">
              <LogOut size={16} aria-hidden="true" />
              <span className="hide-sm">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="shell">
        <main>
          <div className="main-head">
            <h1>
              Notes
              {!loading && <span className="count">{notes.length}</span>}
            </h1>
            <button className="btn btn-primary" onClick={() => setNoteDialog({ note: null })} disabled={isFull || loading}>
              <Plus size={18} aria-hidden="true" />
              New note
            </button>
          </div>

          {isFull && (
            <p className="callout" role="status">
              This workspace has used all {limit} notes on the Free plan.{' '}
              {isAdmin ? 'Upgrade to Pro to add more.' : 'Ask an admin to upgrade it to Pro.'}
            </p>
          )}

          {notes.length > SEARCH_FROM && (
            <div className="toolbar">
              <div className="search">
                <Search size={18} aria-hidden="true" />
                <label className="sr-only" htmlFor="search">Search notes</label>
                <input
                  id="search"
                  className="input"
                  type="search"
                  placeholder="Search notes"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className="notes" aria-busy="true" aria-label="Loading notes">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton"><i /><i /></div>
              ))}
            </div>
          ) : loadError ? (
            <div className="notes">
              <div className="empty">
                <h2>Notes did not load</h2>
                <p>{loadError}</p>
                <button className="btn btn-secondary" onClick={() => { setLoading(true); void loadNotes(); }}>Try again</button>
              </div>
            </div>
          ) : notes.length === 0 ? (
            <div className="notes">
              <div className="empty">
                <h2>No notes in {tenant?.name} yet</h2>
                <p>Notes you write here are visible to your workspace and nobody else.</p>
                <button className="btn btn-primary" onClick={() => setNoteDialog({ note: null })}>Write the first note</button>
              </div>
            </div>
          ) : visible.length === 0 ? (
            <div className="notes">
              <div className="empty">
                <h2>No matches</h2>
                <p>Nothing in this workspace matches “{query}”.</p>
                <button className="btn btn-secondary" onClick={() => setQuery('')}>Clear search</button>
              </div>
            </div>
          ) : (
            <NotesList
              notes={visible}
              currentUserId={user.id}
              isAdmin={isAdmin}
              onEdit={(note) => setNoteDialog({ note })}
              onDelete={setToDelete}
            />
          )}
        </main>

        <aside className="side" aria-label="Workspace">
          <section className="panel">
            <h2>{isFree ? 'Free plan' : 'Pro plan'}</h2>
            {isFree ? (
              <>
                <div className="usage"><b>{notes.length}</b><span>of {limit} notes used</span></div>
                {limit <= 10 ? (
                  <div className="meter" data-full={isFull ? '' : undefined} aria-hidden="true">
                    {Array.from({ length: limit }, (_, i) => <i key={i} data-on={i < used ? '' : undefined} />)}
                  </div>
                ) : (
                  <div className="meter-bar" aria-hidden="true"><i style={{ width: `${(used / limit) * 100}%` }} /></div>
                )}
                {isAdmin ? (
                  <button className={`btn ${isFull ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setUpgradeOpen(true)}>Upgrade to Pro</button>
                ) : (
                  <p className="panel-note">Only workspace admins can change the plan.</p>
                )}
              </>
            ) : (
              <>
                <div className="usage"><b>{notes.length}</b><span>notes, no plan limit</span></div>
                {tenant?.is_demo && <p className="panel-note">Demo workspaces are capped at 100 notes.</p>}
              </>
            )}
          </section>

          <details className="access">
            <summary>Your access as {ROLE_LABEL[role].toLowerCase()}</summary>
            <ul className="caps" style={{ fontSize: '0.875rem', gap: 8 }}>
              {CAPABILITIES.map((c) => {
                const allowed = c.roles.includes(role);
                return (
                  <li key={c.id} data-allowed={allowed}>
                    {allowed ? <Check size={16} aria-hidden="true" /> : <Minus size={16} aria-hidden="true" />}
                    <span>
                      {c.label}
                      <span className="sr-only">{allowed ? ' (allowed)' : ' (not allowed)'}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        </aside>
      </div>

      <NoteDialog open={noteDialog !== null} note={noteDialog?.note ?? null} onClose={() => setNoteDialog(null)} onSave={saveNote} />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this note?"
        body={toDelete ? `“${toDelete.title}” will be removed for everyone in ${tenant?.name}. This cannot be undone.` : ''}
        confirmLabel="Delete note"
        danger
        onClose={() => setToDelete(null)}
        onConfirm={deleteNote}
      />
      <ConfirmDialog
        open={upgradeOpen}
        title={`Upgrade ${tenant?.name} to Pro?`}
        body={`This lifts the ${limit}-note limit for everyone in the workspace.${tenant?.is_demo ? ' Demo workspaces return to Free every night.' : ''}`}
        confirmLabel="Upgrade to Pro"
        onClose={() => setUpgradeOpen(false)}
        onConfirm={upgrade}
      />
      <ToastRegion toasts={toasts} />
    </div>
  );
}
