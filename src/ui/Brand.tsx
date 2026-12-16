/** Stacked notes on an accent tile: separate notebooks that share a desk. */
export function Brand() {
  return (
    <span className="brand">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect width="28" height="28" rx="7" fill="var(--accent)" />
        <rect x="11" y="6" width="11" height="13" rx="2.5" fill="var(--accent-ink)" opacity="0.5" />
        <rect x="6" y="9.5" width="12" height="13" rx="2.5" fill="var(--accent-ink)" />
        <path d="M9 14.25h6M9 17.75h3.5" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className="brand-text">NotesApp</span>
    </span>
  );
}
