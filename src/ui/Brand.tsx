/** Stacked notes on a tile: separate notebooks that share a desk. Fixed brand colours, never the tenant accent. */
export function Brand() {
  return (
    <span className="brand">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill="var(--brand)" />
        <rect x="11.5" y="5.5" width="11" height="13" rx="3" fill="var(--brand-ink)" opacity="0.45" />
        <rect x="5.5" y="9.5" width="13" height="13" rx="3" fill="var(--brand-ink)" />
        <path d="M9 14.5h6M9 18h3.5" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="brand-text">NotesApp</span>
    </span>
  );
}
