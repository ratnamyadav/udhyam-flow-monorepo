'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import {
  Button,
  type Column,
  DataList,
  Dialog,
  EmptyState,
  Field,
  FormError,
  Input,
  Notice,
  Page,
  QueryError,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { Clock, Plus, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { initialsOf } from '@/components/app-shell/workspace-mark';
import { HoursEditor } from '@/components/schedule/hours-editor';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { useDialogGuard } from '@/lib/use-unsaved-guard';

type Resource = inferRouterOutputs<AppRouter>['resource']['list'][number];
type Location = inferRouterOutputs<AppRouter>['location']['list'][number];

function Avatar({ r }: { r: Pick<Resource, 'avatar' | 'name'> }) {
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-fg"
    >
      {r.avatar || initialsOf(r.name)}
    </span>
  );
}

export default function TeamMembersPage() {
  const { isAdmin } = useWorkspace();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const resources = trpc.resource.list.useQuery();
  const locations = trpc.location.list.useQuery();
  const [editing, setEditing] = useState<Resource | 'new' | null>(null);
  const [hoursFor, setHoursFor] = useState<Resource | null>(null);

  const locById = new Map((locations.data ?? []).map((l) => [l.id, l]));
  const multiLocation = (locations.data?.length ?? 0) > 1;

  const remove = trpc.resource.remove.useMutation({
    onSuccess: async (_r, vars) => {
      await utils.resource.list.invalidate();
      const name = resources.data?.find((r) => r.id === vars.id)?.name ?? 'Team member';
      toast.success(`${name} removed`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't remove them.")),
  });

  async function onRemove(r: Resource) {
    const ok = await confirm({
      title: `Remove ${r.name}?`,
      body: 'Nobody can book them any more. Their past bookings are kept. If they have bookings still to come, cancel or move those first.',
      confirmLabel: `Remove ${r.name}`,
      cancelLabel: 'Keep them',
      tone: 'danger',
    });
    if (ok) remove.mutate({ id: r.id });
  }

  const columns: Column<Resource>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (r) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar r={r} />
          <span className="min-w-0">
            <span className="block truncate font-medium text-ink">{r.name}</span>
            <span className="block truncate text-sm text-ink-mute">
              {[r.title, r.meetingUrl ? 'Own video room' : null].filter(Boolean).join(', ')}
            </span>
          </span>
        </span>
      ),
    },
    ...(multiLocation
      ? [
          {
            key: 'location',
            header: 'Location',
            mobileLabel: true,
            cell: (r: Resource) => locById.get(r.locationId)?.name ?? 'Removed location',
          },
        ]
      : []),
  ];

  const noLocations = locations.data && locations.data.length === 0;

  return (
    <Page>
      <SettingsPageHeader
        href="/settings/resources"
        memberNote="add, edit or remove team members, or change their hours"
        actions={
          isAdmin && resources.data?.length && !noLocations ? (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Add team member
            </Button>
          ) : undefined
        }
      />
      {noLocations ? (
        <Notice
          tone="neutral"
          title="Add a location first"
          className="mb-6"
          action={
            <Link href="/settings/locations" className="font-medium underline underline-offset-4">
              Go to Locations
            </Link>
          }
        >
          Every team member works at a location.
        </Notice>
      ) : null}
      {resources.error || locations.error ? (
        <QueryError
          message={errorMessage(resources.error ?? locations.error)}
          retrying={resources.isFetching || locations.isFetching}
          onRetry={() => {
            void resources.refetch();
            void locations.refetch();
          }}
        />
      ) : !resources.data || !locations.data ? (
        <SkeletonList rows={3} />
      ) : (
        <DataList
          rows={resources.data}
          columns={columns}
          rowKey={(r) => r.id}
          rowLabel={(r) => r.name}
          caption="Team members"
          actions={(r) => (
            <span className="flex flex-wrap justify-end gap-1">
              <Button variant="ghost" size="sm" onClick={() => setHoursFor(r)}>
                <Clock aria-hidden />
                Hours<span className="sr-only"> for {r.name}</span>
              </Button>
              {isAdmin ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
                    Edit<span className="sr-only"> {r.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    pending={remove.isPending && remove.variables?.id === r.id}
                    onClick={() => onRemove(r)}
                  >
                    Remove<span className="sr-only"> {r.name}</span>
                  </Button>
                </>
              ) : null}
            </span>
          )}
          empty={
            <EmptyState
              icon={<UsersRound />}
              title="No team members yet"
              body="Add the people (or rooms, courts or chairs) customers book. Each gets their own hours and a column on your day view."
              action={
                isAdmin && !noLocations ? (
                  <Button onClick={() => setEditing('new')}>
                    <Plus aria-hidden />
                    Add your first team member
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}

      {editing && locations.data ? (
        <ResourceDialog
          resource={editing === 'new' ? null : editing}
          locations={locations.data}
          onClose={() => setEditing(null)}
          onCreated={(r) => setHoursFor(r)}
        />
      ) : null}
      {hoursFor ? (
        <HoursDialog
          resource={hoursFor}
          location={locById.get(hoursFor.locationId)}
          canEdit={isAdmin}
          onClose={() => setHoursFor(null)}
        />
      ) : null}
    </Page>
  );
}

function HoursDialog({
  resource,
  location,
  canEdit,
  onClose,
}: {
  resource: Resource;
  location: Location | undefined;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const canClose = useDialogGuard(dirty, onClose, {
    body: "These hours haven't been saved.",
  });
  return (
    <Dialog
      open
      variant="drawer"
      onClose={onClose}
      canClose={canClose}
      title={`${resource.name}'s hours`}
      description={location ? `At ${location.name}` : undefined}
    >
      <HoursEditor
        resourceId={resource.id}
        timeZone={location?.timezone ?? 'UTC'}
        disabled={!canEdit}
        onDirtyChange={setDirty}
      />
    </Dialog>
  );
}

const MEETING_HINT =
  'For online services. Leave empty and each online booking gets its own video room, no account needed.';

function ResourceDialog({
  resource,
  locations,
  onClose,
  onCreated,
}: {
  resource: Resource | null;
  locations: Location[];
  onClose: () => void;
  onCreated: (r: Resource) => void;
}) {
  const formId = useId();
  const utils = trpc.useUtils();
  const toast = useToast();
  const initial = {
    name: resource?.name ?? '',
    title: resource?.title ?? '',
    avatar: resource?.avatar ?? '',
    meetingUrl: resource?.meetingUrl ?? '',
    locationId: resource?.locationId ?? locations[0]?.id ?? '',
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<{ name?: string; meetingUrl?: string; avatar?: string }>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const meetRef = useRef<HTMLInputElement>(null);
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (k) => initial[k] !== form[k],
  );
  const canClose = useDialogGuard(dirty, onClose);

  const create = trpc.resource.create.useMutation({
    onSuccess: async (created) => {
      const list = await utils.resource.list.fetch();
      await utils.resource.list.invalidate();
      toast.success(`${form.name.trim()} added. Now set their hours.`);
      onClose();
      const row = list.find((r) => r.id === (created as { id?: string })?.id);
      if (row) onCreated(row);
    },
  });
  const update = trpc.resource.update.useMutation({
    onSuccess: async () => {
      await utils.resource.list.invalidate();
      toast.success('Team member saved');
      onClose();
    },
  });
  const mutation = resource ? update : create;

  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (k in errors) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (form.name.trim().length < 2) next.name = 'Enter their name, at least 2 letters.';
    const link = form.meetingUrl.trim();
    if (link && !/^https:\/\/\S+$/.test(link))
      next.meetingUrl = 'Paste the full link, starting with https://';
    setErrors(next);
    if (next.name) return nameRef.current?.focus();
    if (next.meetingUrl) return meetRef.current?.focus();
    const payload = {
      name: form.name.trim(),
      title: form.title.trim(),
      avatar: form.avatar.trim().toUpperCase(),
      locationId: form.locationId,
    };
    if (resource) {
      // '' clears the link (online bookings then get a generated room).
      update.mutate({ id: resource.id, ...payload, meetingUrl: link });
    } else {
      create.mutate({
        ...payload,
        title: payload.title || undefined,
        avatar: payload.avatar || undefined,
        meetingUrl: link || undefined,
      });
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      canClose={canClose}
      title={resource ? `Edit ${resource.name}` : 'Add a team member'}
      footer={
        <>
          <Button variant="outline" onClick={() => canClose() && onClose()}>
            Cancel
          </Button>
          <Button type="submit" form={formId} pending={mutation.isPending}>
            {resource ? 'Save' : 'Add team member'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        <div className="flex items-end gap-3">
          <Avatar r={{ name: form.name || '?', avatar: form.avatar }} />
          <Field label="Name" error={errors.name} required className="flex-1">
            <Input
              ref={nameRef}
              placeholder="Dr. Anika Patel"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Field label="Title" optional hint="Shown under their name, like “Physiotherapist”.">
            <Input value={form.title} onChange={(e) => set('title')(e.target.value)} />
          </Field>
          <Field label="Initials" optional hint="Up to 4 letters.">
            <Input
              maxLength={4}
              autoCapitalize="characters"
              placeholder={initialsOf(form.name || 'A P')}
              value={form.avatar}
              onChange={(e) => set('avatar')(e.target.value)}
            />
          </Field>
        </div>
        {locations.length > 1 || resource ? (
          <Field
            label="Location"
            hint={resource ? 'Moving them keeps their bookings where they were made.' : undefined}
          >
            <Select value={form.locationId} onChange={(e) => set('locationId')(e.target.value)}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Video meeting link" optional error={errors.meetingUrl} hint={MEETING_HINT}>
          <Input
            ref={meetRef}
            type="url"
            inputMode="url"
            placeholder="https://meet.google.com/abc-defg-hij"
            value={form.meetingUrl}
            onChange={(e) => set('meetingUrl')(e.target.value)}
          />
        </Field>
        <FormError>{mutation.error ? errorMessage(mutation.error) : null}</FormError>
      </form>
    </Dialog>
  );
}
