import { useEffect, useRef } from 'react';

/** Cloudflare Turnstile (free). Renders nothing unless VITE_TURNSTILE_SITE_KEY is set, so the
 *  app works without it; turn CAPTCHA on in Supabase (Auth, Attack Protection) at the same time. */
export const CAPTCHA_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function load(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve();
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    const el = existing ?? Object.assign(document.createElement('script'), { src: SCRIPT, async: true });
    el.addEventListener('load', () => resolve());
    el.addEventListener('error', () => reject(new Error('captcha script failed')));
    if (!existing) document.head.appendChild(el);
  });
}

export function Captcha({ onToken }: { onToken: (token: string | undefined) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!CAPTCHA_SITE_KEY || !box.current) return;
    let id: string | undefined;
    let cancelled = false;
    load().then(() => {
      if (cancelled || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: CAPTCHA_SITE_KEY,
        callback: (t: string) => onToken(t),
        'expired-callback': () => onToken(undefined),
        'error-callback': () => onToken(undefined),
      });
    }).catch(() => onToken(undefined));
    return () => {
      cancelled = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [onToken]);
  if (!CAPTCHA_SITE_KEY) return null;
  return <div ref={box} className="captcha" />;
}
