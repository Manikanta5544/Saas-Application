import { useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { NOTE_CONTENT_MAX, NOTE_TITLE_MAX, type Note } from '../lib/supabase';

interface Props {
  open: boolean;
  note: Note | null; // null = create
  onClose: () => void;
  onSave: (title: string, content: string) => Promise<void>;
}

export function NoteDialog({ open, note, onClose, onSave }: Props) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="note-dialog-title">
      <NoteForm note={note} onClose={onClose} onSave={onSave} />
    </Dialog>
  );
}

// Mounted only while the dialog is open, so every open starts with fresh state.
function NoteForm({ note, onClose, onSave }: Omit<Props, 'open'>) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [content, setContent] = useState(note?.content ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await onSave(title.trim(), content);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the note.');
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit();
      }}
      style={{ display: 'grid', gap: 18 }}
    >
      <div className="dialog-head">
        <h2 id="note-dialog-title">{note ? 'Edit note' : 'New note'}</h2>
      </div>
      <div className="field">
        <div className="field-row">
          <label className="label" htmlFor="note-title">Title</label>
          <span className="hint">{title.length}/{NOTE_TITLE_MAX}</span>
        </div>
        <input
          id="note-title"
          className="input"
          value={title}
          maxLength={NOTE_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
          required
        />
      </div>
      <div className="field">
        <div className="field-row">
          <label className="label" htmlFor="note-content">Note</label>
          <span className="hint">{content.length}/{NOTE_CONTENT_MAX}</span>
        </div>
        <textarea
          id="note-content"
          className="input"
          value={content}
          maxLength={NOTE_CONTENT_MAX}
          onChange={(e) => setContent(e.target.value)}
        />
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving || !title.trim()}>
          {saving ? <span className="spinner" aria-hidden="true" /> : null}
          {note ? 'Save changes' : 'Create note'}
        </button>
      </div>
    </form>
  );
}
