'use client';

import {
  Card,
  CardBody,
  FormError,
  Notice,
  Page,
  QueryError,
  Section,
  Skeleton,
  Switch,
  useToast,
} from '@udyamflow/ui';
import { useWorkspace } from '@/components/app-shell/workspace-context';
import { SettingsPageHeader } from '@/components/settings/settings-nav';
import { errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';

// Customer-facing confirmation channels. Each switch saves the moment it's
// flipped; there's no separate Save button on this page.
//
// WhatsApp reminders go out from the hourly cron (/api/cron/reminders).
// Meta only delivers business-initiated messages from approved templates.
// Platform setup (never shown to owners): approve these Utility/English
// templates on the messaging number:
//   booking_reminder: {{1}} name, {{2}} practitioner, {{3}} date & time,
//     {{4}} join link or booking ref; quick replies Confirm, Cancel, Reschedule
//   booking_reminder_pay: booking_reminder + URL button "Pay now" pointing at
//     <app url>/pay/{{1}}
//   booking_confirmed_online: booking_confirmed ({{1}} to {{4}}) + {{5}} join link

type Key = 'enableSms' | 'enableWhatsapp';

const CHANNELS: { key: Key; label: string; on: string; off: string; body: string }[] = [
  {
    key: 'enableSms',
    label: 'SMS confirmations',
    on: 'SMS confirmations turned on',
    off: 'SMS confirmations turned off',
    body: 'Text customers their booking details and reference when a booking is confirmed.',
  },
  {
    key: 'enableWhatsapp',
    label: 'WhatsApp confirmations',
    on: 'WhatsApp confirmations turned on',
    off: 'WhatsApp confirmations turned off',
    body: 'Send the same confirmation on WhatsApp to customers who gave a phone number.',
  },
];

export default function NotificationsSettingsPage() {
  const utils = trpc.useUtils();
  const toast = useToast();
  const { isAdmin } = useWorkspace();
  const status = trpc.notifications.status.useQuery();
  const settings = trpc.tenant.getSettings.useQuery();
  const update = trpc.tenant.updateSettings.useMutation({
    onSuccess: async (_res, vars) => {
      await utils.tenant.getSettings.invalidate();
      const c = CHANNELS.find((x) => vars[x.key] !== undefined);
      if (c) toast.success(vars[c.key] ? c.on : c.off);
    },
  });

  const configured = status.data?.msg91 ?? false;
  const error = settings.error ?? status.error;
  const loaded = settings.isSuccess && status.isSuccess;

  return (
    <Page width="narrow">
      <SettingsPageHeader
        href="/settings/notifications"
        description="Choose how customers hear about their bookings. Customers who leave an email address always get an email confirmation. Each switch saves straight away."
        memberNote="change how customers are notified"
      />

      {error ? (
        <QueryError
          message={errorMessage(error)}
          retrying={settings.isFetching || status.isFetching}
          onRetry={() => {
            if (settings.error) void settings.refetch();
            if (status.error) void status.refetch();
          }}
        />
      ) : (
        <div className="space-y-8">
          <Section id="confirmations" title="Booking confirmations">
            {loaded && !configured ? (
              <Notice tone="warning" title="Text and WhatsApp messages aren’t available yet">
                They aren’t turned on for your workspace. Contact support to switch them on.
              </Notice>
            ) : null}
            <Card>
              <CardBody className="divide-y divide-border p-0">
                {CHANNELS.map((c) => {
                  const pendingHere = update.isPending && update.variables?.[c.key] !== undefined;
                  const checked = pendingHere
                    ? !!update.variables?.[c.key]
                    : (settings.data?.[c.key] ?? false);
                  return (
                    <div key={c.key} className="px-5 py-4">
                      {loaded ? (
                        <Switch
                          label={c.label}
                          description={c.body}
                          checked={checked}
                          disabled={!isAdmin || !configured || update.isPending}
                          onCheckedChange={(v) =>
                            update.mutate(
                              c.key === 'enableSms' ? { enableSms: v } : { enableWhatsapp: v },
                            )
                          }
                        />
                      ) : (
                        <div role="status" aria-label="Loading" className="space-y-2">
                          <Skeleton className="h-4 w-48" />
                          <Skeleton className="h-4 w-full" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardBody>
            </Card>
            <FormError>
              {update.error ? errorMessage(update.error, "Couldn't save that change.") : null}
            </FormError>
          </Section>

          <Section id="reminders" title="Reminders">
            <Card>
              <CardBody className="text-sm text-ink-mute">
                Reminders go out on WhatsApp about 24 hours before each confirmed booking (by SMS if
                only SMS is on). Customers can tap Confirm, Cancel or Reschedule, and unpaid
                bookings for priced services also get a Pay now link.
              </CardBody>
            </Card>
          </Section>
        </div>
      )}
    </Page>
  );
}
