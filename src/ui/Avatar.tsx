/** Initials in a quiet circle. "You" takes the workspace accent so your own rows are easy to find. */
export function Avatar({ name, me = false, size = 32 }: { name: string; me?: boolean; size?: number }) {
  const parts = name.split('@')[0].split(/[._\-\s]+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
  return (
    <span className="avatar" data-me={me ? '' : undefined} style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
      {initials}
    </span>
  );
}

