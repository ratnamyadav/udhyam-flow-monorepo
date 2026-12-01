// One set of booking status names for every owner screen (dashboard,
// bookings list, booking details), so "no_show" never shows up raw.
export const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending_payment: { label: 'Awaiting payment', color: 'var(--color-ink-mute)' },
  // accent-ink, not accent: the chip sits on accent-soft and a light brand
  // accent would be unreadable there.
  confirmed: { label: 'Confirmed', color: 'var(--accent-ink)' },
  completed: { label: 'Completed', color: 'var(--color-success, #3d7c4d)' },
  cancelled: { label: 'Cancelled', color: 'var(--color-ink-mute)' },
  no_show: { label: 'No-show', color: 'var(--color-danger, #b00020)' },
  expired: { label: 'Expired', color: 'var(--color-ink-soft)' },
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status]?.label ?? status.replace(/_/g, ' ');
}
