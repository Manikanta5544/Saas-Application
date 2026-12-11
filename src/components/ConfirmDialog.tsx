import { useState } from 'react';
import { Dialog } from '../ui/Dialog';

interface Props {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDialog({ open, ...rest }: Props) {
  return (
    <Dialog open={open} onClose={rest.onClose} labelledBy="confirm-title" width={440}>
      <ConfirmBody {...rest} />
    </Dialog>
  );
}

function ConfirmBody({ title, body, confirmLabel, danger, onClose, onConfirm }: Omit<Props, 'open'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <>
      <div className="dialog-head">
        <div>
          <h2 id="confirm-title">{title}</h2>
          <p>{body}</p>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={run} disabled={busy} autoFocus>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {confirmLabel}
        </button>
      </div>
    </>
  );
}
