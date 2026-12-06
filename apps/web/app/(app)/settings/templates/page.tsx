'use client';

import {
  formatDuration,
  formatTime,
  PROFESSIONS,
  type ProfessionId,
  TEMPLATES,
} from '@udyamflow/tokens';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  cn,
  FormError,
  Page,
  QueryError,
  Skeleton,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// Sample slots are stored as "09:30"; shown in the viewer's 12-hour style.
const sampleTime = (hhmm: string) => formatTime(new Date(`2000-01-01T${hhmm}:00Z`), 'UTC');

export default function TemplatePickerPage() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useWorkspace();
  const formId = useId();
  const settings = trpc.tenant.getSettings.useQuery();
  const update = trpc.tenant.updateSettings.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.tenant.getSettings.invalidate();
      router.refresh();
      const t = TEMPLATES.find((x) => x.id === vars.templateId);
      toast.success(`${t?.title ?? 'Template'} applied`);
    },
  });

  const current = (settings.data?.templateId as ProfessionId | undefined) ?? null;
  // Nothing is preselected until the saved template is known.
  const [selected, setSelected] = useState<ProfessionId | null>(null);
  useEffect(() => {
    if (settings.isSuccess) setSelected((s) => s ?? current ?? TEMPLATES[0]?.id ?? null);
  }, [settings.isSuccess, current]);

  const selectedTemplate = TEMPLATES.find((t) => t.id === selected) ?? null;
  const profession = selected ? PROFESSIONS[selected] : null;
  const dirty = !!selected && selected !== current;

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !dirty || !selectedTemplate) return;
    const ok = await confirm({
      title: `Switch to ${selectedTemplate.title}?`,
      body: 'Your booking page and dashboard switch to this template’s wording, and services without their own length use its default slot length. Your services, team and bookings stay as they are.',
      confirmLabel: 'Apply template',
      cancelLabel: 'Keep current template',
    });
    if (ok) update.mutate({ templateId: selected, profession: selected });
  }

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/templates"
        description="A ready-made starting point for your booking page: the words it uses and the default slot length. Your services, team and bookings are kept."
        memberNote="switch the template"
      />
      {settings.error ? (
        <QueryError
          message={errorMessage(settings.error)}
          retrying={settings.isFetching}
          onRetry={() => void settings.refetch()}
        />
      ) : !settings.isSuccess || !selected || !profession || !selectedTemplate ? (
        <div role="status" aria-label="Loading" className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <div className="space-y-2">
            {TEMPLATES.map((t) => (
              <Skeleton key={t.id} className="h-16 w-full" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <form
          id={formId}
          noValidate
          onSubmit={apply}
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]"
        >
          <fieldset className="min-w-0 space-y-2">
            <legend className="mb-2 text-sm font-medium text-ink">Templates</legend>
            {TEMPLATES.map((t) => {
              const on = selected === t.id;
              return (
                <label
                  key={t.id}
                  className={cn(
                    'flex min-h-14 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border bg-surface px-3 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink',
                    on ? 'border-ink bg-surface-mute' : 'border-border hover:bg-surface-mute',
                  )}
                >
                  <input
                    type="radio"
                    name="template"
                    value={t.id}
                    checked={on}
                    onChange={() => setSelected(t.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-bg text-ink"
                  >
                    {PROFESSIONS[t.id].icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                      {t.title}
                      {current === t.id ? <Badge tone="success">Current</Badge> : null}
                    </span>
                    <span className="block text-sm text-ink-mute">{t.tagline}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          <Card className="min-w-0">
            <CardHeader
              title={selectedTemplate.title}
              description={selectedTemplate.tagline}
              actions={current === selected ? <Badge tone="success">Current</Badge> : undefined}
            />
            <CardBody>
              <dl className="grid grid-cols-1 gap-x-10 gap-y-5 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-ink-mute">Who people book</dt>
                  <dd className="mt-1 text-ink">
                    {profession.resourcePlural} (one {profession.resourceLabel.toLowerCase()})
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-mute">Default slot</dt>
                  <dd className="mt-1 text-ink">
                    {profession.slotLabel}, {formatDuration(profession.slotDuration)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-mute">People who book are called</dt>
                  <dd className="mt-1 text-ink">
                    {profession.bookingNoun.charAt(0).toUpperCase() +
                      profession.bookingNoun.slice(1)}
                    s
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-mute">Sample times</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {profession.sampleSlots.slice(0, 4).map((s) => (
                      <span
                        key={s}
                        className="rounded-[var(--radius-control)] border border-border-strong px-2 py-0.5 tabular-nums text-ink"
                      >
                        {sampleTime(s)}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
              {selectedTemplate.features.length ? (
                <div className="mt-6">
                  <h3 className="text-sm font-medium text-ink">Made for</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-mute">
                    {selectedTemplate.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <FormError className="mt-5">
                {update.error ? errorMessage(update.error, "Couldn't apply the template.") : null}
              </FormError>
            </CardBody>
            {isAdmin ? (
              <CardFooter>
                <Button type="submit" form={formId} disabled={!dirty} pending={update.isPending}>
                  {dirty ? 'Apply template' : 'This is your template'}
                </Button>
              </CardFooter>
            ) : null}
          </Card>
        </form>
      )}
    </Page>
  );
}
