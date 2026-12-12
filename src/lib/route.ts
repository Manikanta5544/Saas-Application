import { useCallback, useEffect, useState } from 'react';

/** Hash routes (#/team). A hash router needs no server rewrites and cannot collide with the
 *  auth redirect, which arrives as #access_token=... and is consumed by supabase-js. */
function read(): string {
  const raw = window.location.hash;
  if (!raw.startsWith('#/')) return '/';
  const path = raw.slice(1).split('?')[0];
  return path === '' ? '/' : path;
}

export function useRoute(): [string, (to: string) => void] {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const navigate = useCallback((to: string) => {
    window.location.hash = to === '/' ? '' : to;
    window.scrollTo(0, 0);
  }, []);
  return [route, navigate];
}
