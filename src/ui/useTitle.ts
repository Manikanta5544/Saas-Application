import { useEffect } from 'react';

/**
 * Keeps the browser tab and the screen-reader page title in step with the screen.
 * Tabs cut titles off on the right, so the part that identifies the page comes first
 * and signed-in screens use the workspace name instead of the app name.
 */
export function useTitle(title: string, suffix: string | null = 'NotesApp') {
  useEffect(() => {
    document.title = title ? (suffix ? `${title} · ${suffix}` : title) : 'NotesApp';
  }, [title, suffix]);
}
