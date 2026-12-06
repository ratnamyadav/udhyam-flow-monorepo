import { Badge, buttonVariants, Card, CardBody, cn, Logo } from '@udyamflow/ui';
import Link from 'next/link';
import { getStaff } from '@/lib/staff';
import { APP_URL } from '@/lib/urls';
import { StaffNav } from './nav';
import { SignOutButton } from './sign-out-button';

// Every signed-in page (/dashboard/**, /gst) shares this shell. Signed-out
// visitors are redirected by getStaff(); signed-in non-staff see a plain
// "staff only" page with a way out instead of the panel. Each page and server
// action re-checks the role on its own.
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { user, caller } = await getStaff();

  if (!caller) return <StaffOnly email={user.email} />;

  return (
    <>
      <SkipLink />
      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border bg-surface px-3 py-5 lg:flex">
          <Brand className="px-3" />
          <StaffNav layout="rail" />
          <div className="mt-auto space-y-2 border-t border-border px-3 pt-4">
            <p className="truncate text-sm text-ink-mute" title={user.email}>
              {user.email}
            </p>
            <SignOutButton className="-ml-3" />
          </div>
        </aside>

        <header className="sticky top-0 z-30 border-b border-border bg-surface lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2">
            <Brand />
            <SignOutButton />
          </div>
          <StaffNav layout="bar" />
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 outline-none">
          {children}
        </main>
      </div>
    </>
  );
}

function Brand({ className }: { className?: string }) {
  return (
    <Link href="/dashboard" className={cn('flex items-center gap-2', className)}>
      <Logo />
      <Badge tone="brand">Staff</Badge>
    </Link>
  );
}

function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-pop"
    >
      Skip to content
    </a>
  );
}

function StaffOnly({ email }: { email: string }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4 py-10">
      <Card className="w-full max-w-[30rem]">
        <CardBody className="space-y-5 p-6 sm:p-8">
          <Logo />
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-semibold leading-tight text-ink">
              This area is for UdyamFlow staff
            </h1>
            <p className="text-base text-ink-mute">
              You're signed in as <span className="font-medium text-ink">{email}</span>, which
              doesn't have staff access. If you work at UdyamFlow, ask an existing admin to give
              your account staff access, then sign in again.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={APP_URL} className={buttonVariants({ variant: 'primary' })}>
              Go to your UdyamFlow account
            </a>
            <SignOutButton variant="outline" size="md" />
          </div>
        </CardBody>
      </Card>
    </main>
  );
}

export const dynamic = 'force-dynamic';
