import { useCallback, useRef, useState } from 'react';
import type { PushToast } from './toast-context';

export type Toast = { id: number; kind: 'ok' | 'error'; text: string; action?: { label: string; onClick: () => void } };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push: PushToast = useCallback((text, options = {}) => {
    const id = next.current++;
    const kind = options.kind ?? 'ok';
    setToasts((t) => [...t, { id, kind, text, action: options.action }]);
    window.setTimeout(() => dismiss(id), options.ttl ?? (kind === 'error' ? 6000 : 3500));
    return id;
  }, [dismiss]);
  return { toasts, push, dismiss };
}
