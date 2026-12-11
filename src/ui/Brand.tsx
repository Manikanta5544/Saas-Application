/** Two overlapping sheets: separate notebooks that share a desk. */
export function Brand() {
  return (
    <span className="brand">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="13" height="13" rx="3" stroke="currentColor" strokeWidth="2" />
        <rect x="8" y="8" width="13" height="13" rx="3" fill="currentColor" />
      </svg>
      <span className="brand-text">NotesApp</span>
    </span>
  );
}
