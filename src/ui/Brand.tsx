/** A page with text lines, and a second sheet behind it: separate notebooks that share a desk. */
export function Brand() {
  return (
    <span className="brand">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 3h11.5A2.5 2.5 0 0 1 21 5.5V17"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.5"
        />
        <rect x="2.5" y="7" width="15" height="15" rx="3.5" fill="currentColor" />
        <path
          d="M6.5 12.5h7M6.5 17h4.5"
          stroke="var(--accent-ink)"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
      <span className="brand-text">NotesApp</span>
    </span>
  );
}
