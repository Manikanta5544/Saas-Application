import { useEffect } from 'react';

/** Keeps the browser tab and the screen-reader page title in step with the screen. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · NotesApp` : 'NotesApp';
  }, [title]);
}
