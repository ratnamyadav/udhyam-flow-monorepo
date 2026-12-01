import { PROFESSIONS, TEMPLATES } from '@udyamflow/tokens';

export function TemplatesGrid() {
  return (
    <section
      id="templates"
      className="px-4 sm:px-8 lg:px-14 py-12 sm:py-20 lg:py-30 max-w-[1280px] mx-auto scroll-mt-20"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-8 lg:gap-20 items-start">
        <div className="lg:sticky lg:top-24">
          <div
            className="text-xs uppercase tracking-wider mb-3.5 font-medium"
            style={{ color: 'var(--color-highlight)' }}
          >
            One platform · six templates
          </div>
          <h2
            className="text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.05] font-medium m-0 text-ink"
            style={{ letterSpacing: '-1.4px', textWrap: 'balance' }}
          >
            Built for whatever
            <br />
            gets booked.
          </h2>
          <p className="text-base text-ink-mute mt-5 leading-relaxed">
            Each template provides profession-specific labels and default slot lengths. You change
            the parts that matter — never the plumbing.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {TEMPLATES.map((t) => (
            <div
              key={t.id}
              className="bg-surface border border-border rounded-xl p-6 hover:border-border-strong transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-surface-mute grid place-items-center text-base text-ink mb-4">
                {PROFESSIONS[t.id].icon}
              </div>
              <div className="text-base font-medium mb-1 text-ink">{t.title}</div>
              <div className="text-[13px] text-ink-mute mb-3.5 leading-relaxed">{t.tagline}</div>
              <div className="flex flex-wrap gap-1.5">
                {t.features.slice(0, 3).map((f) => (
                  <span
                    key={f}
                    className="text-[11px] px-2 py-0.5 bg-surface-mute text-ink-mute rounded"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
