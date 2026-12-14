import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import { NotesAPI, TeamAPI, TenantsAPI, PAGE_SIZE } from '../lib/api';
import type { Note, Usage, Visibility } from '../lib/supabase';
import { CAPABILITIES, ROLE_LABEL } from '../lib/roles';
import { useToast } from '../ui/toast-context';
import { NotesList } from './NotesList';
import { NoteDialog } from './NoteDialog';
import { ConfirmDialog } from './ConfirmDialog';

const SEARCH_FROM = 5;
const UNDO_MS = 6000;

type NoteDialogState = { note: Note | null } | null;

export function NotesPage() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [notes, setNotes] = useState<Note[]>([]);
  const [total, setTotal] = useState(0);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [noteDialog, setNoteDialog] = useState<NoteDialogState>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const pending = useRef(new Map<string, { timer: number; run: () => Promise<void> }>());
  const seq = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = useCallback(async (q: string) => {
    const mine = ++seq.current;
    try {
      setLoadError('');
      const [page, u] = await Promise.all([NotesAPI.search(q, 0), TenantsAPI.usage()]);
      if (mine !== seq.current) return; // a newer search is in flight
      setNotes(page.notes);
      setTotal(page.total);
      setUsage(u);
    } catch (err) {
      if (mine === seq.current) setLoadError(err instanceof Error ? err.message : 'Could not load notes.');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(debounced);
  }, [load, debounced]);

  useEffect(() => {
    TeamAPI.members().then((m) => setAuthors(Object.fromEntries(m.map((p) => [p.id, p.email])))).catch(() => undefined);
  }, []);

  // Deletes that are still inside their undo window are committed when the page goes away.
  useEffect(() => {
    const queue = pending.current;
    const flush = () => queue.forEach(({ timer, run }) => { window.clearTimeout(timer); void run(); });
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  // "/" jumps to search and "n" starts a note, unless the person is typing or a dialog is open.
  const dialogOpen = noteDialog !== null || upgradeOpen;
  const canCreate = !loading && !!user && !(user.tenant?.subscription_plan !== 'pro' && (usage?.notes ?? notes.length) >= (user.tenant?.note_limit ?? 3));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || dialogOpen) return;
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === '/' && searchRef.current) { e.preventDefault(); searchRef.current.focus(); }
      if (e.key === 'n' && canCreate) { e.preventDefault(); setNoteDialog({ note: null }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen, canCreate]);

  if (!user) return null;
  const isAdmin = user.profile?.role === 'admin';
  const role = user.profile?.role ?? 'member';
  const tenant = user.tenant;
  const isFree = tenant?.subscription_plan !== 'pro';
  const limit = tenant?.note_limit ?? 3;
  const used = usage?.notes ?? notes.length;
  const isFull = isFree && used >= limit;
  const shown = notes.filter((n) => !hidden.has(n.id));

  const loadMore = async () => {
    setMore(true);
    try {
      const page = await NotesAPI.search(debounced, notes.length, PAGE_SIZE);
      setNotes((cur) => [...cur, ...page.notes.filter((n) => !cur.some((c) => c.id === n.id))]);
      setTotal(page.total);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load more notes.', { kind: 'error' });
    } finally {
      setMore(false);
    }
  };

  const saveNote = async (title: string, content: string, visibility: Visibility) => {
    const editing = noteDialog?.note;
    if (editing) await NotesAPI.updateNote(editing.id, title, content, visibility);
    else await NotesAPI.createNote(title, content, visibility);
    await load(debounced);
    setNoteDialog(null);
    toast(editing ? 'Changes saved.' : 'Note created.');
  };

  const removeNote = (note: Note) => {
    const unhide = () => setHidden((h) => { const n = new Set(h); n.delete(note.id); return n; });
    const run = async () => {
      pending.current.delete(note.id);
      try {
        await NotesAPI.deleteNote(note.id);
        setHidden((h) => { const n = new Set(h); n.delete(note.id); return n; });
        void load(debounced);
      } catch (err) {
        unhide();
        toast(err instanceof Error ? err.message : 'Could not delete the note.', { kind: 'error' });
      }
    };
    setHidden((h) => new Set(h).add(note.id));
    const timer = window.setTimeout(() => void run(), UNDO_MS);
    pending.current.set(note.id, { timer, run });
    toast('Note deleted.', {
      ttl: UNDO_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          window.clearTimeout(timer);
          pending.current.delete(note.id);
          unhide();
        },
      },
    });
  };

  const upgrade = async () => {
    if (!tenant) return;
    if (tenant.is_demo) {
      await TenantsAPI.upgradeTenant(tenant.slug);
      await refreshUser();
      toast(`${tenant.name} is now on Pro.`);
    } else {
      await TenantsAPI.requestUpgrade();
      toast('Request sent. We will be in touch about Pro.');
    }
    setUpgradeOpen(false);
  };

  const searching = debounced !== '';
  const showSearch = searching || query !== '' || (usage?.notes ?? total) > SEARCH_FROM;

  return (
    <div className="shell">
      <section aria-labelledby="notes-h">
        <div className="main-head">
          <h1 id="notes-h">
            Notes
            {!loading && <span className="count">{searching ? `${total} found` : total}</span>}
          </h1>
          <button className="btn btn-primary" onClick={() => setNoteDialog({ note: null })} disabled={isFull || loading} aria-keyshortcuts="n">
            <Plus size={18} aria-hidden="true" />
            New note
            <kbd className="kbd" aria-hidden="true">N</kbd>
          </button>
        </div>

        {isFull && (
          <p className="callout" role="status">
            This workspace has used all {limit} notes on the Free plan.{' '}
            {isAdmin ? (tenant?.is_demo ? 'Upgrade to Pro to add more.' : 'Request Pro to add more.') : 'Ask an admin to upgrade it to Pro.'}
          </p>
        )}

        {showSearch && (
          <div className="toolbar">
            <div className="search">
              <Search size={18} aria-hidden="true" />
              <label className="sr-only" htmlFor="search">Search notes</label>
              <input id="search" ref={searchRef} className="input" type="search" placeholder="Search notes" aria-keyshortcuts="/" value={query} onChange={(e) => setQuery(e.target.value)} />
              {!query && <kbd className="kbd kbd-search" aria-hidden="true">/</kbd>}
            </div>
          </div>
        )}

        {loading ? (
          <div className="notes" aria-busy="true" aria-label="Loading notes">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton"><i /><i /></div>)}
          </div>
        ) : loadError ? (
          <div className="notes">
            <div className="empty">
              <h2>Notes did not load</h2>
              <p>{loadError}</p>
              <button className="btn btn-secondary" onClick={() => { setLoading(true); void load(debounced); }}>Try again</button>
            </div>
          </div>
        ) : shown.length === 0 && searching ? (
          <div className="notes">
            <div className="empty">
              <h2>No matches</h2>
              <p>Nothing you can see matches “{debounced}”.</p>
              <button className="btn btn-secondary" onClick={() => setQuery('')}>Clear search</button>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <div className="notes">
            <div className="empty">
              <h2>No notes in {tenant?.name} yet</h2>
              <p>Notes are shared with your workspace by default. Mark one “Only me” to keep it to yourself.</p>
              <button className="btn btn-primary" onClick={() => setNoteDialog({ note: null })}>Write the first note</button>
            </div>
          </div>
        ) : (
          <>
            <NotesList notes={shown} currentUserId={user.id} isAdmin={isAdmin} authors={authors} onEdit={(note) => setNoteDialog({ note })} onDelete={removeNote} />
            {notes.length < total && (
              <div className="more">
                <button className="btn btn-secondary" onClick={() => void loadMore()} disabled={more}>
                  {more ? <span className="spinner" aria-hidden="true" /> : null}
                  Show more
                </button>
                <span className="fine">{notes.length} of {total}</span>
              </div>
            )}
          </>
        )}
      </section>

      <aside className="side" aria-label="Workspace">
        <section className="panel">
          <h2>{isFree ? 'Free plan' : 'Pro plan'}</h2>
          {isFree ? (
            <>
              <div className="usage"><b>{used}</b><span>of {limit} notes used</span></div>
              {limit <= 10 ? (
                <div className="meter" data-full={isFull ? '' : undefined} aria-hidden="true">
                  {Array.from({ length: limit }, (_, i) => <i key={i} data-on={i < used ? '' : undefined} />)}
                </div>
              ) : (
                <div className="meter-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>
              )}
              {usage && usage.notes > total && !searching && (
                <p className="panel-note">The count includes private notes you cannot see.</p>
              )}
              {isAdmin ? (
                <button className={`btn ${isFull ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setUpgradeOpen(true)}>
                  {tenant?.is_demo ? 'Upgrade to Pro' : 'Request Pro'}
                </button>
              ) : (
                <p className="panel-note">Only workspace admins can change the plan.</p>
              )}
            </>
          ) : (
            <>
              <div className="usage"><b>{used}</b><span>notes, no plan limit</span></div>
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
                  <span>{c.label}<span className="sr-only">{allowed ? ' (allowed)' : ' (not allowed)'}</span></span>
                </li>
              );
            })}
          </ul>
        </details>
      </aside>

      <NoteDialog open={noteDialog !== null} note={noteDialog?.note ?? null} onClose={() => setNoteDialog(null)} onSave={saveNote} />
      <ConfirmDialog
        open={upgradeOpen}
        title={tenant?.is_demo ? `Upgrade ${tenant.name} to Pro?` : `Request Pro for ${tenant?.name}?`}
        body={
          tenant?.is_demo
            ? `This lifts the ${limit}-note limit for everyone in the workspace. Demo workspaces return to Free every night.`
            : 'Pro is set up by the service operator, not by a checkout. Sending this request records it in the workspace activity log.'
        }
        confirmLabel={tenant?.is_demo ? 'Upgrade to Pro' : 'Send request'}
        onClose={() => setUpgradeOpen(false)}
        onConfirm={upgrade}
      />
    </div>
  );
}
