import { Lock, Pencil, Trash2 } from 'lucide-react';
import type { Note } from '../lib/supabase';
import { timeAgo } from '../lib/time';
import { Avatar } from '../ui/Avatar';
import { displayName } from '../lib/names';

interface Props {
  notes: Note[];
  currentUserId: string;
  isAdmin: boolean;
  /** user id to email, for showing who wrote each note */
  authors: Record<string, string>;
  onEdit: (note: Note) => void;
  onDelete: (note: Note) => void;
}

export function NotesList({ notes, currentUserId, isAdmin, authors, onEdit, onDelete }: Props) {
  return (
    <ul className="notes">
      {notes.map((note) => {
        const mine = note.user_id === currentUserId;
        const author = authors[note.user_id];
        return (
          <li key={note.id} className="note">
            <Avatar name={author ?? 'teammate'} me={mine} />
            <div className="note-main">
              <h3 className="note-title">{note.title}</h3>
              {note.content ? <p className="note-body">{note.content}</p> : null}
              <div className="note-meta">
                <span className="by">{mine ? 'You' : author ? displayName(author) : 'Former member'}</span>
                {note.visibility === 'private' && (
                  <span className="private"><Lock size={13} aria-hidden="true" />Only you</span>
                )}
                <time dateTime={note.created_at} title={new Date(note.created_at).toLocaleString()}>
                  {timeAgo(note.created_at)}
                </time>
              </div>
            </div>
            {(mine || isAdmin) && (
              <div className="note-actions">
                {mine && (
                  <button className="btn btn-icon" onClick={() => onEdit(note)} aria-label={`Edit ${note.title}`}>
                    <Pencil size={17} aria-hidden="true" />
                  </button>
                )}
                <button className="btn btn-icon" data-danger onClick={() => onDelete(note)} aria-label={`Delete ${note.title}`}>
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
