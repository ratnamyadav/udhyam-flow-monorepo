// The one piece of UdyamFlow chrome on a tenant page: small, neutral, last.
export function PoweredBy({ className }: { className?: string }) {
  return (
    <p className={`text-xs text-ink-soft ${className ?? ''}`}>
      <a
        href="/?ref=booking-page"
        className="inline-flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
      >
        Booking by UdyamFlow
      </a>
    </p>
  );
}
