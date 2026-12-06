'use client';

import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@udyamflow/api';
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatMoney,
  formatTime,
  formatZone,
  zoneDiffers,
} from '@udyamflow/tokens';
import {
  Badge,
  Button,
  buttonVariants,
  cn,
  Dialog,
  Menu,
  type MenuItem,
  QueryError,
  Skeleton,
  StatusBadge,
  useConfirm,
  useToast,
} from '@udyamflow/ui';
import {
  ExternalLink,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Phone,
  ReceiptText,
  UserRound,
  Video,
} from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { useActiveRole } from '@/components/app-shell/use-role';
import {
  canRefund,
  durationMin,
  isOnlinePayment,
  owesPayment,
  PAY_METHOD_LABEL,
  PAYMENT_LABEL,
  PAYMENT_TONE,
} from '@/lib/booking-status';
import { errorCode, errorMessage } from '@/lib/errors';
import { trpc } from '@/lib/trpc/react';
import { RefundDialog, TakePaymentDialog } from './payment-dialogs';
import { RescheduleDialog } from './staff-booking';

export type BookingDetailData = inferRouterOutputs<AppRouter>['booking']['get'];

function sourceWords(source: string | null) {
  if (source === 'staff') return 'Added by your team';
  if (source === 'ai-assistant') return "Booked through a customer's AI assistant";
  if (source) return `Booked online, from ${source}`;
  return 'Booked online';
}

function whatsappHref(phone: string) {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 10 ? `https://wa.me/${digits}` : null;
}

/** The booking drawer used by Today and Bookings. */
export function BookingDrawer({
  bookingId,
  onClose,
}: {
  bookingId: string | null;
  onClose: () => void;
}) {
  const query = trpc.booking.get.useQuery(
    { id: bookingId ?? '' },
    { enabled: !!bookingId, retry: (n, err) => errorCode(err) !== 'NOT_FOUND' && n < 2 },
  );
  const b = query.data && query.data.id === bookingId ? query.data : null;
  return (
    <Dialog
      open={!!bookingId}
      onClose={onClose}
      variant="drawer"
      title={b ? b.customerName : 'Booking'}
      description={b ? <BookingWhen b={b} /> : undefined}
      footer={b ? <BookingActions b={b} placement="drawer" /> : undefined}
    >
      {query.error ? (
        <QueryError
          title={errorCode(query.error) === 'NOT_FOUND' ? 'Booking not found' : "This didn't load"}
          message={
            errorCode(query.error) === 'NOT_FOUND'
              ? 'It may belong to another workspace, or the link is wrong.'
              : errorMessage(query.error)
          }
          onRetry={errorCode(query.error) === 'NOT_FOUND' ? undefined : () => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : b ? (
        <BookingSummary b={b} />
      ) : (
        <BookingSummarySkeleton />
      )}
      {b ? (
        <div className="mt-6 border-t border-border pt-4">
          <Link
            href={`/bookings/${b.id}`}
            className="text-sm text-ink-mute underline-offset-4 hover:underline"
          >
            Open as a page
          </Link>
        </div>
      ) : null}
    </Dialog>
  );
}

export function BookingWhen({ b }: { b: BookingDetailData }) {
  return (
    <>
      {formatDate(b.slotStart, b.timezone)}, {formatTime(b.slotStart, b.timezone)} to{' '}
      {formatTime(b.slotEnd, b.timezone)}
      {zoneDiffers(b.timezone) ? ` (${formatZone(b.timezone, b.slotStart)})` : ''}
    </>
  );
}

export function BookingSummarySkeleton() {
  return (
    <div role="status" aria-label="Loading booking" className="space-y-5">
      <Skeleton className="h-6 w-40 rounded-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2 text-sm">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function Block({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
        {actions ? <div className="flex gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Everything about a booking, read-only, with inline payment/invoice actions. */
export function BookingSummary({ b }: { b: BookingDetailData }) {
  const { isAdmin } = useActiveRole();
  const tz = b.timezone;
  const currency = b.currency ?? 'INR';
  const refunds = trpc.payment.listRefunds.useQuery(
    { bookingId: b.id },
    { enabled: b.refundedCents > 0 || b.paymentStatus.includes('refund') },
  );
  const invoicing = trpc.invoicing.status.useQuery(undefined, { staleTime: 60_000 });
  const canInvoice = (invoicing.data?.provider ?? 'none') !== 'none';
  const [paying, setPaying] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const utils = trpc.useUtils();
  const toast = useToast();
  const createInvoice = trpc.invoicing.create.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.booking.get.invalidate({ id: b.id }),
        utils.invoicing.list.invalidate(),
      ]);
      toast.success('Invoice issued');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const phoneWa = b.customerPhone ? whatsappHref(b.customerPhone) : null;
  const owes = owesPayment(b);
  const refundable = isAdmin && canRefund(b);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={b.status} />
        {b.amountCents || b.paymentStatus !== 'unpaid' ? (
          <Badge tone={PAYMENT_TONE[b.paymentStatus] ?? 'neutral'}>
            {PAYMENT_LABEL[b.paymentStatus] ?? b.paymentStatus}
          </Badge>
        ) : null}
        {b.customerConfirmedAt && b.status === 'confirmed' ? (
          <Badge tone="success">Customer confirmed</Badge>
        ) : null}
      </div>

      <Block title="Customer">
        <dl className="divide-y divide-border">
          <Row label="Name">
            {b.customerId ? (
              <Link
                href={`/customers/${b.customerId}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {b.customerName}
              </Link>
            ) : (
              b.customerName
            )}
          </Row>
          {b.customerPhone ? <Row label="Phone">{b.customerPhone}</Row> : null}
          {b.customerEmail ? (
            <Row label="Email">
              <span className="break-all">{b.customerEmail}</span>
            </Row>
          ) : null}
        </dl>
        <div className="flex flex-wrap gap-2 pt-2">
          {b.customerPhone ? (
            <a
              href={`tel:${b.customerPhone}`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <Phone aria-hidden />
              Call
            </a>
          ) : null}
          {phoneWa ? (
            <a
              href={phoneWa}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <MessageCircle aria-hidden />
              WhatsApp
            </a>
          ) : null}
          {b.customerEmail ? (
            <a
              href={`mailto:${b.customerEmail}`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <Mail aria-hidden />
              Email
            </a>
          ) : null}
          {b.customerId ? (
            <Link
              href={`/customers/${b.customerId}`}
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            >
              <UserRound aria-hidden />
              Customer history
            </Link>
          ) : null}
        </div>
      </Block>

      <Block title="Appointment">
        <dl className="divide-y divide-border">
          <Row label="Service">{b.serviceName ?? 'No service chosen'}</Row>
          <Row label="Length">{formatDuration(durationMin(b))}</Row>
          <Row label="With">{b.resourceName}</Row>
          <Row label="Where">{b.locationName}</Row>
          {b.meetingUrl ? (
            <Row label="Online">
              <a
                href={b.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
              >
                <Video aria-hidden className="size-4" />
                Join link
              </a>
            </Row>
          ) : null}
          {b.cancelReason ? <Row label="Reason">{b.cancelReason}</Row> : null}
        </dl>
      </Block>

      <Block
        title="Payment"
        actions={
          <>
            {owes ? (
              <Button size="sm" variant="outline" onClick={() => setPaying(true)}>
                Take payment
              </Button>
            ) : null}
            {refundable ? (
              <Button size="sm" variant="outline" onClick={() => setRefunding(true)}>
                Refund
              </Button>
            ) : null}
          </>
        }
      >
        <dl className="divide-y divide-border">
          <Row label="Price">{b.amountCents ? formatMoney(b.amountCents, currency) : 'Free'}</Row>
          {b.amountCents || b.paymentStatus !== 'unpaid' ? (
            <Row label="Status">{PAYMENT_LABEL[b.paymentStatus] ?? b.paymentStatus}</Row>
          ) : null}
          {b.paymentProvider && b.paymentStatus !== 'unpaid' ? (
            <Row label="Paid by">
              {PAY_METHOD_LABEL[b.paymentProvider] ?? 'Online'}
              {b.paidAt ? `, ${formatDateTime(b.paidAt, tz)}` : ''}
            </Row>
          ) : null}
          {b.refundedCents > 0 ? (
            <Row label="Refunded">{formatMoney(b.refundedCents, currency)}</Row>
          ) : null}
        </dl>
        {b.paymentStatus === 'paid' && b.paymentProvider && !isOnlinePayment(b.paymentProvider) ? (
          <p className="pt-1 text-xs text-ink-soft">
            Desk payments are refunded by hand, not through UdyamFlow.
          </p>
        ) : null}
        {refunds.data?.length ? (
          <ul className="space-y-1 pt-2 text-sm text-ink-mute">
            {refunds.data.map((r) => (
              <li key={r.id}>
                {formatMoney(r.amountCents, currency)} refund, {formatDateTime(r.createdAt, tz)}
                {r.status === 'failed'
                  ? ' (failed)'
                  : r.status === 'succeeded'
                    ? ''
                    : ' (in progress)'}
              </li>
            ))}
          </ul>
        ) : null}
      </Block>

      <Block title="Invoice">
        {b.invoice ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
            <ReceiptText aria-hidden className="size-4 text-ink-soft" />
            {b.invoice.number ? `Invoice ${b.invoice.number}` : 'Invoice'}
            {b.invoice.status === 'pending' ? ' (being issued)' : ''}
            {b.invoice.hostedUrl ? (
              <a
                href={b.invoice.hostedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-ink-mute underline-offset-4 hover:underline"
              >
                Open
                <ExternalLink aria-hidden className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
          </p>
        ) : isAdmin &&
          canInvoice &&
          b.serviceId &&
          b.status !== 'cancelled' &&
          b.status !== 'expired' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-mute">No invoice yet.</p>
            <Button
              size="sm"
              variant="outline"
              pending={createInvoice.isPending}
              onClick={() => createInvoice.mutate({ bookingId: b.id })}
            >
              Issue invoice
            </Button>
          </div>
        ) : (
          <p className="text-sm text-ink-mute">
            {canInvoice ? (
              'No invoice for this booking.'
            ) : (
              <>
                Invoicing is off.{' '}
                {isAdmin ? (
                  <Link href="/settings/invoicing" className="underline underline-offset-4">
                    Set it up
                  </Link>
                ) : null}
              </>
            )}
          </p>
        )}
      </Block>

      <Block title="History">
        <ol className="space-y-2 text-sm">
          <HistoryItem when={formatDateTime(b.createdAt, tz)}>{sourceWords(b.source)}</HistoryItem>
          {b.reminderSentAt ? (
            <HistoryItem when={formatDateTime(b.reminderSentAt, tz)}>Reminder sent</HistoryItem>
          ) : null}
          {b.customerConfirmedAt ? (
            <HistoryItem when={formatDateTime(b.customerConfirmedAt, tz)}>
              Customer confirmed on WhatsApp
            </HistoryItem>
          ) : null}
          {b.paidAt ? <HistoryItem when={formatDateTime(b.paidAt, tz)}>Paid</HistoryItem> : null}
          {b.status === 'cancelled' ? (
            <HistoryItem>Cancelled{b.cancelReason ? `: ${b.cancelReason}` : ''}</HistoryItem>
          ) : null}
          {b.status === 'expired' ? (
            <HistoryItem>Payment wasn't finished in time, so the hold expired</HistoryItem>
          ) : null}
        </ol>
      </Block>

      {owes ? (
        <TakePaymentDialog booking={b} open={paying} onClose={() => setPaying(false)} />
      ) : null}
      {refundable ? (
        <RefundDialog booking={b} open={refunding} onClose={() => setRefunding(false)} />
      ) : null}
    </div>
  );
}

function HistoryItem({ when, children }: { when?: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-border-strong" />
      <span className="min-w-0">
        <span className="text-ink">{children}</span>
        {when ? <span className="block text-xs text-ink-soft">{when}</span> : null}
      </span>
    </li>
  );
}

/**
 * Status actions for one booking. Each button shows its own pending state;
 * destructive ones ask first; Complete and No-show can be undone.
 */
export function BookingActions({
  b,
  placement,
}: {
  b: BookingDetailData;
  placement: 'drawer' | 'page';
}) {
  const { isAdmin } = useActiveRole();
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const [rescheduling, setRescheduling] = useState(false);
  const [paying, setPaying] = useState(false);
  const refresh = () =>
    Promise.all([utils.booking.invalidate(), utils.customer.listBookings.invalidate()]);
  const onError = (err: unknown) => toast.error(errorMessage(err));

  const reopen = trpc.booking.reopen.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success('Booking is confirmed again');
    },
    onError,
  });
  const undo = { label: 'Undo', onClick: () => reopen.mutate({ id: b.id }) };
  const complete = trpc.booking.markComplete.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success(`Marked ${b.customerName} as completed`, { action: undo });
    },
    onError,
  });
  const noShow = trpc.booking.markNoShow.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success(`Marked ${b.customerName} as a no-show`, { action: undo });
    },
    onError,
  });
  const cancel = trpc.booking.cancel.useMutation({
    onSuccess: async (res) => {
      await refresh();
      if (res.refundError) {
        toast.error(
          `Booking cancelled, but the refund didn't go through: ${res.refundError} Try Refund again.`,
        );
      } else if (res.refundPending) {
        toast.success('Booking cancelled. The refund is on its way.');
      } else if (res.refunded) {
        toast.success('Booking cancelled and refunded');
      } else {
        toast.success('Booking cancelled');
      }
    },
    onError,
  });

  const confirmed = b.status === 'confirmed';
  const paidOnline = canRefund(b);
  const owes = owesPayment(b);
  const amount = b.amountCents
    ? formatMoney(b.amountCents - b.refundedCents, b.currency ?? 'INR')
    : '';

  async function onCancel() {
    const ok = await confirm({
      title: `Cancel ${b.customerName}'s booking?`,
      body: paidOnline
        ? `They paid ${amount} online. Cancelling doesn't refund them${isAdmin ? ' — use Cancel and refund for that' : ''}. They'll be told the booking is cancelled.`
        : "The time becomes free again and they'll be told it's cancelled.",
      confirmLabel: 'Cancel booking',
      cancelLabel: 'Keep booking',
      tone: 'danger',
    });
    if (ok) cancel.mutate({ id: b.id });
  }

  async function onCancelRefund() {
    const ok = await confirm({
      title: `Cancel and refund ${amount}?`,
      body: `${b.customerName}'s booking is cancelled and ${amount} goes back the way they paid.`,
      confirmLabel: `Cancel and refund ${amount}`,
      cancelLabel: 'Keep booking',
      tone: 'danger',
    });
    if (ok) cancel.mutate({ id: b.id, refund: true });
  }

  const more: MenuItem[] = [];
  if (confirmed)
    more.push({ label: 'Mark as no-show', onSelect: () => noShow.mutate({ id: b.id }) });
  if (b.status === 'completed' || b.status === 'no_show')
    more.push({ label: 'Mark as confirmed again', onSelect: () => reopen.mutate({ id: b.id }) });
  if (confirmed || b.status === 'pending_payment')
    more.push({ label: 'Cancel booking', tone: 'danger', onSelect: () => void onCancel() });
  if (isAdmin && confirmed && paidOnline)
    more.push({
      label: 'Cancel and refund',
      tone: 'danger',
      onSelect: () => void onCancelRefund(),
    });

  const anyPending = cancel.isPending || noShow.isPending || reopen.isPending;
  const menuUp =
    '[&>[role=menu]]:bottom-full [&>[role=menu]]:top-auto [&>[role=menu]]:mb-1.5 [&>[role=menu]]:mt-0';

  return (
    <div
      className={cn(
        'flex w-full flex-wrap items-center gap-2',
        placement === 'drawer' ? 'justify-end' : 'justify-start',
      )}
    >
      {more.length ? (
        <Menu
          label="More actions"
          align={placement === 'drawer' ? 'start' : 'end'}
          className={cn(placement === 'drawer' && menuUp, placement === 'drawer' && 'mr-auto')}
          triggerClassName={buttonVariants({ variant: 'ghost', size: 'md' })}
          trigger={
            <>
              {anyPending ? (
                <span
                  className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                  aria-hidden
                />
              ) : (
                <MoreHorizontal aria-hidden />
              )}
              More
            </>
          }
          items={more}
        />
      ) : null}
      {confirmed ? (
        <Button variant="outline" onClick={() => setRescheduling(true)}>
          Reschedule
        </Button>
      ) : null}
      {owes && !confirmed ? <Button onClick={() => setPaying(true)}>Take payment</Button> : null}
      {confirmed ? (
        <Button pending={complete.isPending} onClick={() => complete.mutate({ id: b.id })}>
          Mark completed
        </Button>
      ) : null}
      <RescheduleDialog booking={rescheduling ? b : null} onClose={() => setRescheduling(false)} />
      {owes ? (
        <TakePaymentDialog booking={b} open={paying} onClose={() => setPaying(false)} />
      ) : null}
    </div>
  );
}
