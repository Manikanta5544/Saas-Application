/** Sends uncaught browser errors to /api/report (Vercel logs). Capped per page load so a
 *  crash loop cannot flood the endpoint. No third-party service, no personal data. */
let sent = 0;
const MAX = 5;

function send(message: string, stack?: string) {
  if (sent >= MAX) return;
  sent += 1;
  const body = JSON.stringify({ message, stack, route: window.location.hash.split('?')[0] });
  try {
    if (!navigator.sendBeacon?.('/api/report', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
    }
  } catch {
    /* reporting must never throw */
  }
}

export function installErrorReporting() {
  window.addEventListener('error', (e) => send(e.message || 'error', e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    send(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : undefined);
  });
}
