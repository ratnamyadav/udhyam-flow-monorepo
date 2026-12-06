'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import { env } from '@udyamflow/env/next';
import { formatDate } from '@udyamflow/tokens';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardBody,
  type Column,
  CopyField,
  DataList,
  EmptyState,
  FormError,
  Page,
  QueryError,
  Section,
  Skeleton,
  SkeletonList,
  Switch,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import { Bot } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { browserTimezone } from '@/lib/timezones';
import { trpc } from '@/lib/trpc/react';

// Connect AI assistants (MCP) to this workspace, see and disconnect them, and
// choose whether customers' assistants can book. Connecting is personal (the
// assistant acts as the signed-in person), so members can connect their own;
// only the customer-booking switch is for owners and admins.

type Assistant = inferRouterOutputs<AppRouter>['assistants']['list'][number];

const APP_URL = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
const MCP_URL = `${APP_URL}/api/mcp`;
const BOOK_URL = `${APP_URL}/api/mcp/book`;

const STEPS: { app: string; steps: string[] }[] = [
  {
    app: 'Claude',
    steps: [
      'Open Settings, then Connectors.',
      'Choose Add custom connector and paste the connection link.',
      'Choose Add, then Connect.',
    ],
  },
  {
    app: 'ChatGPT',
    steps: [
      'Open Settings, then Apps & Connectors, then Advanced, and turn on Developer mode.',
      'Choose Create and paste the connection link.',
      'Pick OAuth, then choose Create.',
    ],
  },
];

export default function AssistantsPage() {
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useWorkspace();
  const connected = trpc.assistants.list.useQuery();
  const disconnect = trpc.assistants.disconnect.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.assistants.list.invalidate();
      const name = connected.data?.find((a) => a.id === vars.id)?.name ?? 'Assistant';
      toast.success(`${name} disconnected`);
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't disconnect the assistant.")),
  });
  const settings = trpc.tenant.getSettings.useQuery();
  const update = trpc.tenant.updateSettings.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.tenant.getSettings.invalidate();
      toast.success(
        vars.assistantBooking
          ? 'Bookings from assistants turned on'
          : 'Bookings from assistants turned off',
      );
    },
  });

  // The Cursor install link carries base64 config; built after mount.
  const [cursorLink, setCursorLink] = useState<string | null>(null);
  useEffect(() => {
    setCursorLink(
      `cursor://anysphere.cursor-deeplink/mcp/install?name=UdyamFlow&config=${btoa(
        JSON.stringify({ url: MCP_URL }),
      )}`,
    );
  }, []);

  async function onDisconnect(a: Assistant) {
    const name = a.name ?? 'this assistant';
    const ok = await confirm({
      title: `Disconnect ${name}?`,
      body: 'It loses access to this workspace straight away. You can connect it again any time.',
      confirmLabel: 'Disconnect',
      cancelLabel: 'Keep connected',
      tone: 'danger',
    });
    if (ok) disconnect.mutate({ id: a.id });
  }

  const zone = browserTimezone();
  const columns: Column<Assistant>[] = [
    {
      key: 'name',
      header: 'Assistant',
      cell: (a) => a.name ?? 'Assistant',
    },
    {
      key: 'access',
      header: 'Access',
      cell: (a) =>
        a.canMakeChanges ? (
          <Badge tone="info">Can view and make changes</Badge>
        ) : (
          <Badge>View only</Badge>
        ),
    },
    {
      key: 'connected',
      header: 'Connected',
      mobileLabel: true,
      cell: (a) => formatDate(a.connectedAt, zone, { weekday: false }),
    },
  ];

  const assistantBooking = update.isPending
    ? !!update.variables?.assistantBooking
    : (settings.data?.assistantBooking ?? true);

  return (
    <Page width="narrow">
      <SettingsPageHeader
        href="/settings/assistants"
        description="Run your business by chatting: “What’s my day tomorrow?”, “Book Priya with Dr Rao on Friday at 4”, “Block next Monday for Diwali”. Works with Claude, ChatGPT and other assistants. There are no keys to manage; you just sign in."
        memberNote="change whether customers’ assistants can book"
      />

      <div className="space-y-8">
        <Section
          id="connect"
          title="Connect your assistant"
          description="You’ll sign in with your usual email code and choose what the assistant may do. It can’t issue refunds, change payment settings or manage your team."
        >
          <Card>
            <CardBody className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">Connection link</p>
                <CopyField value={MCP_URL} label="Connection link" className="min-h-11" />
              </div>
              {STEPS.map((s) => (
                <div key={s.app}>
                  <h3 className="text-sm font-medium text-ink">{s.app}</h3>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-ink-mute">
                    {s.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
              ))}
              <div>
                <h3 className="text-sm font-medium text-ink">Cursor</h3>
                {cursorLink ? (
                  <a
                    href={cursorLink}
                    className={buttonVariants({ variant: 'outline', className: 'mt-2' })}
                  >
                    Add to Cursor
                  </a>
                ) : (
                  <Skeleton className="mt-2 h-11 w-36" />
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-medium text-ink">Claude Code</h3>
                <p className="text-sm text-ink-mute">Run this in your terminal.</p>
                <CopyField
                  value={`claude mcp add --transport http udyamflow ${MCP_URL}`}
                  label="Claude Code command"
                  className="min-h-11"
                />
              </div>
            </CardBody>
          </Card>
        </Section>

        <Section
          id="connected"
          title="Connected assistants"
          description="Assistants you’ve connected to this workspace."
        >
          <Card>
            {connected.error ? (
              <CardBody>
                <QueryError
                  message={errorMessage(connected.error)}
                  retrying={connected.isFetching}
                  onRetry={() => void connected.refetch()}
                />
              </CardBody>
            ) : !connected.data ? (
              <SkeletonList rows={2} />
            ) : (
              <DataList
                rows={connected.data}
                columns={columns}
                rowKey={(a) => a.id}
                caption="Connected assistants"
                actions={(a) => (
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    className="max-sm:h-11"
                    pending={disconnect.isPending && disconnect.variables?.id === a.id}
                    onClick={() => onDisconnect(a)}
                  >
                    Disconnect<span className="sr-only"> {a.name ?? 'assistant'}</span>
                  </Button>
                )}
                empty={
                  <EmptyState
                    icon={<Bot />}
                    title="No assistants connected yet"
                    body="Copy the connection link above into Claude or ChatGPT, then sign in when it asks."
                  />
                }
              />
            )}
          </Card>
        </Section>

        <Section
          id="customer-assistants"
          title="Bookings from customers’ assistants"
          description="Customers can ask their own assistant to find your business and book a free time, the same as on your booking page. These bookings are marked as made by an AI assistant."
        >
          <Card>
            <CardBody className="space-y-5">
              {settings.error ? (
                <QueryError
                  message={errorMessage(settings.error)}
                  retrying={settings.isFetching}
                  onRetry={() => void settings.refetch()}
                />
              ) : !settings.isSuccess ? (
                <div role="status" aria-label="Loading" className="space-y-2">
                  <Skeleton className="h-4 w-64" />
                  <Skeleton className="h-4 w-40" />
                </div>
              ) : (
                <Switch
                  label="Let AI assistants find and book my business"
                  checked={assistantBooking}
                  disabled={!isAdmin || update.isPending}
                  onCheckedChange={(v) => update.mutate({ assistantBooking: v })}
                />
              )}
              <FormError>
                {update.error ? errorMessage(update.error, "Couldn't save that change.") : null}
              </FormError>
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">Booking link for assistants</p>
                <CopyField
                  value={BOOK_URL}
                  label="Booking link for assistants"
                  className="min-h-11"
                />
              </div>
            </CardBody>
          </Card>
        </Section>
      </div>
    </Page>
  );
}
