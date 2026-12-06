import type { ReactNode } from 'react';
/** Title + body + optional action, for outcome screens (expired, not found…). */
export function OutcomeCard({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-container)] border border-border bg-surface p-5 sm:p-6">
      <h1 className="text-2xl font-semibold leading-tight text-ink break-words">{title}</h1>
      {children ? (
        <div className="mt-2 text-base leading-relaxed text-ink-mute break-words">{children}</div>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </section>
  );
}
