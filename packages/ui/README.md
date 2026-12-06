# @udyamflow/ui — design system

UdyamFlow is the appointment book for small businesses (clinics, salons, courts, tutors), most of them in India. The identity is an appointment-book page: indigo ink on white paper over a cool mist page, with marigold as UdyamFlow's own mark. On a tenant's booking page the tenant's accent is the only strong colour; UdyamFlow's chrome stays neutral there.

## Tokens

Source of truth: `packages/tokens/src/design.ts`. Run `pnpm --filter @udyamflow/tokens build:css` after editing; it regenerates `packages/ui/src/tokens.css` (web) and `apps/mobile/tokens.css`. CI fails if they're stale.

| Utility | Use |
|---|---|
| `bg-bg` | Page background (mist), the unbooked time grid |
| `bg-surface` | Cards, dialogs, inputs (paper) |
| `bg-surface-mute` | Hover rows, quiet fills |
| `border-border` | Decorative rules, card edges |
| `border-border-strong` | **Control boundaries** (inputs, outline buttons, slots) — ≥3:1 |
| `text-ink` / `text-ink-mute` / `text-ink-soft` | Primary / secondary / tertiary text (all ≥5:1) |
| `bg-brand` + `text-on-brand` | Marigold fills. Never marigold text on white |
| `text-highlight` | Rare warm text accent |
| `*-success`, `*-warning`, `*-danger` (+ `-soft`) | Status. Use the `-soft` fill with the strong text |
| `bg-accent` / `text-accent-fg` / `accent-soft` | The **tenant's** colour. Only on tenant-facing pages and tenant previews |

Never hard-code hex or `rgba()` in app code; if a colour is missing, add a token. Dark mode comes free when you only use tokens.

**Type**: Anek Latin (`font-display`: headings, times, prices, counts — it has a width axis: `stretch-condensed` for dense grids, `[font-stretch:112%]`–`stretch-wide` for big headlines) and Mukta (body/UI, the default). Scale: `text-xs` 12 · `text-sm` 14 · `text-base` 16 · `text-lg` 18 · `text-xl` 22 · `text-2xl` 28 · `text-3xl` 40 · `text-4xl` 64. Don't use arbitrary `text-[Npx]`; 12px is the floor. Numbers that line up use `tabular-nums`. There is no monospace in the identity.

**Radius**: `rounded-[var(--radius-control)]` (8px: inputs, buttons, chips, slots) and `rounded-[var(--radius-container)]` (14px: cards, dialogs). Tenant pages derive from the tenant's `--radius` instead.

**Shadow**: `shadow-pop` only for things floating above the page (menus, dialogs, toasts, hovered grid blocks). Cards are border-only.

**Motion**: `animate-pop-in` (dialogs, menus), `animate-sheet-in` (drawers), `animate-toast-in`, `animate-settle` (reserved for the booking-confirmed moment). Motion answers an action; no entrance animations on page sections, no hover-lift on cards. Reduced motion is handled globally.

## Primitives (import from `@udyamflow/ui`)

- **Button** — `variant`: primary · brand · accent (tenant) · outline · ghost · danger · danger-ghost · link; `size`: sm · md · lg · icon · icon-sm; `pending` shows a spinner and blocks repeat clicks. `buttonVariants()` styles links as buttons.
- **Field** + **Input** / **Select** / **Textarea** — wrap any control in `<Field label hint error optional required>`; ids and aria wiring are automatic. **FormError** for submit failures.
- **Switch** (setting that applies immediately; `pending` while it saves) and **Checkbox** (choice inside a form).
- **Card**, **CardHeader** (`title`, `description`, `actions`), **CardBody**, **CardFooter**.
- **Page**, **PageHeader** (`title`, `description`, `actions`, `back`), **Section**.
- **DataList** — table on desktop, labelled stacked rows on phones, from one column definition; optional `onRowClick` + `actions`.
- **Badge**, **StatusBadge** (`status` = booking status → words + tone).
- **Dialog** (`variant="drawer"` for detail panels; `canClose` for unsaved-change guards; bottom sheet on phones).
- **useConfirm()** — replaces `window.confirm`. Label buttons with verbs: `confirmLabel: 'Cancel booking', cancelLabel: 'Keep booking'`.
- **useToast()** — `toast.success('Saved')`, `toast.error(msg)`, `{ action: { label: 'Undo', onClick } }`. Every mutation that succeeds says so.
- **Menu** — real menu semantics for row actions and account menus.
- **Tabs** (view filters) and **Segmented** (small either/or).
- **Skeleton**, **SkeletonList**, **Spinner**, **EmptyState**, **QueryError** (`onRetry`), **Notice**.
- **CopyField** (`visibleLabel` to show its label), **Logo** / **LogoMark**, **TenantLogo**.
- **DayGrid** + **useNow** — the signature schedule view.

Formatting lives in `@udyamflow/tokens`: `formatMoney`, `formatTime`, `formatDate`, `formatDateTime`, `formatWeekday`, `formatMonth`, `formatZone` ("India time"), `zoneDiffers`, `formatDuration`, `formatCadence` ("₹2,000 a month"), `BOOKING_STATUS_LABEL`, `PAYMENT_STATUS_LABEL`. Always format times in the location's timezone, never the browser's. Don't write local formatters.

In apps/web, `errorMessage(err)` from `@/lib/errors` turns any thrown error into copy a person can act on. Never render `err.message` directly.

## Rules

- Every query has a loading state (skeleton, not "Loading…"), an error state with retry, and an empty state that offers the next step.
- Every mutation shows pending on its own control and confirms success (toast or visible change). Destructive actions go through `useConfirm`.
- Forms are `<form onSubmit>` so Enter works; validate on submit, show errors on the field, focus the first invalid one.
- Touch targets ≥44px on touch screens (the primitives grow on `pointer-coarse`). Layouts work at 360px wide.
- Landmarks: one `<main id="main">` per page, one `h1`, headings in order.

## Voice

Plain verbs, sentence case, no filler. A button says what happens ("Save hours", "Cancel booking"), and the toast repeats the verb ("Hours saved"). Errors say what happened and what to do; they don't apologise. Name things as owners do: "team member" or the profession's word (doctor, court), never "resource" in UI copy; "booking link", not "slug"; "automatic payments", not "mandate". Never show env var names, raw enums, IANA ids, or provider SDK messages.

Avoid the generic-template tells: uppercase tracked eyebrow labels, middle-dot meta strings, "→" on buttons, one italic accent word in a headline, numbered 01/02/03 markers on things that aren't steps, big-number stat rows, decorative gradients.
