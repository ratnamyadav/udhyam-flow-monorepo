'use client';

// One team member a service is offered with. Used both in the services list
// (where a tap saves immediately) and the "Add service" form, so the two
// look and behave the same. State is shown with a check mark and
// aria-pressed, not only color.
export function StaffToggle({
  name,
  on,
  disabled,
  onToggle,
}: {
  name: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onToggle}
      className="inline-flex items-center gap-1 text-[12px] px-2.5 py-1 pointer-coarse:min-h-10 rounded-full border disabled:opacity-60 disabled:cursor-not-allowed"
      style={{
        borderColor: on ? 'var(--accent)' : 'var(--color-border)',
        background: on ? 'var(--accent-soft)' : 'transparent',
        color: on ? 'var(--accent-ink)' : 'var(--color-ink-mute)',
      }}
    >
      {on && <span aria-hidden>✓</span>}
      {name}
    </button>
  );
}
