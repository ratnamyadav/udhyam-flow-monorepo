// Contact for privacy, legal and grievance requests. Shown on every legal page.
export const LEGAL_CONTACT_EMAIL = 'udhyamflow@nextflytech.com';
export const LEGAL_ENTITY = 'Nextfly Technologies';

const PROSE =
  '[&_a]:text-ink [&_a]:underline [&_a]:decoration-border-strong [&_a]:underline-offset-2 hover:[&_a]:decoration-ink [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5';

export type LegalSection = { heading: string; body: React.ReactNode };

// Prose pages (support, privacy, terms…). Rendered inside the marketing
// layout, which provides the nav, <main> and footer.
export function LegalPage({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: React.ReactNode;
  sections: LegalSection[];
}) {
  return (
    <article className="mx-auto max-w-[70ch] px-4 pb-20 pt-10 sm:px-6 sm:pt-16">
      <h1 className="font-display text-3xl font-bold leading-tight text-ink [font-stretch:112%]">
        {title}
      </h1>
      <p className="mt-3 text-sm text-ink-soft">Last updated {updated}</p>
      <div className={`mt-8 space-y-4 text-base text-ink-mute ${PROSE}`}>{intro}</div>
      {sections.map((s) => (
        <section key={s.heading} className="mt-10">
          <h2 className="font-display text-xl font-semibold text-ink">{s.heading}</h2>
          <div className={`mt-3 space-y-3 text-base text-ink-mute ${PROSE}`}>{s.body}</div>
        </section>
      ))}
      <section className="mt-10 border-t border-border pt-8">
        <h2 className="font-display text-xl font-semibold text-ink">Contact</h2>
        <p className="mt-3 text-base text-ink-mute">
          {LEGAL_ENTITY}, India. Email{' '}
          <a
            href={`mailto:${LEGAL_CONTACT_EMAIL}`}
            className="text-ink underline decoration-border-strong underline-offset-2 hover:decoration-ink"
          >
            {LEGAL_CONTACT_EMAIL}
          </a>
        </p>
      </section>
    </article>
  );
}
