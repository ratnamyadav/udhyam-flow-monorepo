# UdyamFlow platform audit and plan — 2026-12-06

Scope: `apps/web` (owner app, public booking, marketing, auth, onboarding), `apps/admin`, `apps/mobile`, and the backend packages. Everything here comes from reading the code; nothing was run in a browser or on a device, so contrast and clipping are derived from token values and class names, not observed. Items marked *(suspected)* were not fully traced.

Status: **audit and plan only. No product code has been changed.**

---

## 1. What the audit found

### 1.1 The short version

- The backend's money paths are in good shape. All 14 backend findings from the October audit are fixed; refunds, checkout idempotency and webhook replay are the best-engineered parts of the codebase.
- The UI has no component layer. `packages/ui` has Button, Input, Label, Card, Logo. Everything else is re-typed per page: 43 hand-rolled cards (`Card` is used 0 times), 9 select class strings, 8 status chips, 4 dropdown implementations, 7 money formatters, 13 `confirm()`, 3 `alert()`, 1 `prompt()`.
- There is no feedback system. No toasts, no `error.tsx` / `loading.tsx` anywhere, 16 bare "Loading…" strings, and most mutations succeed silently.
- The visual identity is the current generic default: warm cream page (`#fbfaf8`), Fraunces italic accent word, rust highlight, mono uppercase eyebrows (43 uses), middle-dot meta strings, "→" on buttons, 01–04 markers on a non-sequence, big-number stat row, faux browser chrome.
- There is no type scale: 28 distinct arbitrary `text-[Npx]` sizes across 257 usages; 61 usages at 11px or below.
- Reliability gaps are at the edges, not the core: no timeout on any outbound call, confirmations lost if a webhook invocation dies, tRPC errors never reach Sentry, and a platform-wide `UPDATE` runs on read paths.

### 1.2 Owner web app — highest-impact problems

| # | Problem | Where |
|---|---|---|
| O1 | Owners see the member-only UI on every load: `isAdmin` is `false` while the role query loads, then the page reflows | `components/app-shell/use-role.tsx:14` |
| O2 | Refund amount is collected with `window.prompt` | `(app)/bookings/page.tsx:172-194` |
| O3 | Every destructive action is a native `confirm()`; "Cancel this booking?" is answered OK / Cancel | 13 sites; `memberships-settings.tsx:95,140,149` use `alert()` |
| O4 | Dashboard shows "No bookings yet today" while still loading | `dashboard/page.tsx:249-259`, `:331-345` |
| O5 | The bookings list never shows which service was booked; customer history shows the booking id instead | `bookings/page.tsx:310-414`, `customers/[id]/page.tsx:89-91` |
| O6 | No booking detail view; rows have a hover state but are not clickable; today's rows have no actions | no `bookings/[id]` route |
| O7 | Bookings default to farthest-future first; no Upcoming / Past, no customer search, no location filter | `bookings/page.tsx:81-85`, `router/booking.ts:860,893` |
| O8 | 15 settings pages in one flat dropdown; `/settings` 404s; nav labels do not match page titles | `nav-menus.tsx:17-33` |
| O9 | Working-hours editor saves an invalid row as "closed" with no message; free-text times, no success state | `settings/resources/page.tsx:413-419,491-502` |
| O10 | Most mutations give no success feedback | resources, services, locations, hours, customer save, role change, plans |
| O11 | Environment-variable instructions shown to business owners | `invoicing/page.tsx:545-561`, `cashfree-payout-card.tsx:66-71`, `memberships-settings.tsx:176-199` |
| O12 | Role gating missing in the UI on money pages: members see and fill admin-only forms, then get refused. (Checked: the server is safe — every invoicing mutation calls `requireOrgAdmin`.) | `router/invoicing.ts:58,107,132,180,227`; `cashfree-payout-card.tsx` |
| O13 | Phone layouts break: fixed 5-column grid clipped, unconditional `grid-cols-2`, up to 8 unlabelled wrapping row actions | `memberships-settings.tsx:434-448`, `invoicing/page.tsx:140,262,344`, `bookings/page.tsx:415-535` |
| O14 | Fields outside `Input` are 13px and zoom on iOS; selects are 32px next to 40px inputs | `staff-booking.tsx:12-13`, all `SELECT_CLASS` |

Also: no retry on query errors except customers; customers capped at 200 with no notice and an undebounced search; one `busy` flag disables every row; "Mark paid…" is a `<select>` that fires on change with no undo; status chips put light text on a fixed light tint in dark mode; the density setting does nothing in the owner app; add panels are not `<form>` elements; "Your account" contains only Delete account; dashboard claims "real time" with no polling.

Absent and clearly expected: a day / week schedule view, booking detail, customer lookup when creating a booking, export beyond today, command palette.

### 1.3 Public booking, marketing, auth, onboarding

| # | Problem | Where |
|---|---|---|
| P1 | Booking-link auto-fill sticks at the first character ("Patel Clinic" → `p`), blocking Continue | `onboarding/account/page.tsx:25-27` |
| P2 | A customer can book with a name only, while the copy promises a confirmation email | `booking-interface.tsx:597-618`, `router/booking.ts:453-455` |
| P3 | Confirm button is dead with no stated reason; the form is not a `<form>` | `booking-interface.tsx:428-434,579-663` |
| P4 | Payment is not signalled before the click — button says "Confirm 10:30", then redirects to a gateway | `booking-interface.tsx:632-660` |
| P5 | Booking state is memory-only: Back from the gateway or a refresh loses everything; free bookings have no URL | `booking-interface.tsx:143-192` |
| P6 | Unconfigured tenant shows "No free times on this day" plus a live form | `booking-interface.tsx:410,913,955-975` |
| P7 | Times are 24-hour only; zones are raw IANA ids ("Asia/Kolkata") | `lib/slots.ts:39` and 6 render sites |
| P8 | Membership pages hard-code white on accent (3.09:1 on lime) and pass a font id where a stack is needed | `public-shell.tsx:45,88`, `membership-signup.tsx:86,161` |
| P9 | Slot targets are 40px, 32px in compact density | `booking-interface.tsx:994` |
| P10 | The pay page (opened from WhatsApp on a phone) has 48px gutters and no tenant header | `pay/[bookingId]/page.tsx:118,150` |
| P11 | Sports template headline reads "Book a booking with Court" | `booking-copy.ts:24-33` |
| P12 | A fabricated testimonial (the seeded demo tenant) and a fake "148 bookings ▲ 22%" card are presented as real | `(auth)/layout.tsx:13-28`, `(marketing)/page.tsx:87-91` |
| P13 | Booking-link availability is only checked at step 4, then bounces to step 1 | `onboarding/locations/page.tsx:127-139` |

Also: 1.24:1 control borders; tenant radius applied to some controls only; no `<main>` on most public pages and no `h1` on the inline layout; no address, policy or privacy line on the booking page; thin success screen (no service, price, address, add-to-calendar or manage link; greets "Dr. Anika Patel" as "Dr."); raw SDK errors shown to customers; invoice time always rendered in `Asia/Kolkata`; no `metadataBase`, OG image or favicon; pricing defaults to USD for everyone and shows two time periods as two plans; seven wordings of the primary sign-up action; the hero mock has ten focusable dead buttons and a hard-coded "April 2026"; no `prefers-reduced-motion` handling anywhere.

### 1.4 Mobile (Expo)

| # | Problem | Where |
|---|---|---|
| M1 | Confirmation shows "You're booked ✓" when the status call fails or is missing | `book/[orgSlug]/confirmation.tsx:86-95` |
| M2 | Lists never refresh on their own — no focus, app-state or push-driven refetch | `lib/trpc.tsx:48-66`, `lib/push.ts:13` |
| M3 | The system push prompt fires on first dashboard load with no context | `(app)/_layout.tsx:24` |
| M4 | Pull-to-refresh on Upcoming / Past flashes to a skeleton; so does every tab switch and search | `(app)/bookings/index.tsx:76-108` |
| M5 | New booking reports a failed query as "add a location on the web" | `(app)/bookings/new.tsx:94-103` |
| M6 | Customers can book 14 days out, staff 21; the server allows 90 | `book/[orgSlug]/index.tsx:18`, `slot-picker.tsx:18` |
| M7 | The booking flow has no visible back or exit | `app/_layout.tsx:16` |
| M8 | No keyboard avoidance on time off, sign-in or sign-up *(effect on iOS suspected)* | `bookings/time-off.tsx:91-95` |
| M9 | Chips, time slots, filter pills and text links are 20–36pt | `components/ui.tsx:89`, `slot-picker.tsx:61` |
| M10 | A push for a booking in a non-active workspace lands on "Booking not found." | `lib/push.ts:113-116` |

Also: `?source=` attribution is dropped; long lists are `ScrollView` + `.map`; no retry on errors; safe area hard-coded as `pt-16` / `pt-20`; `global.css` re-declares tokens that have drifted from `packages/tokens`, plus 72 hex literals in props; light mode only; reanimated and gesture-handler installed with zero imports; tablet layout is a width-capped phone layout.

### 1.5 Admin

`/gst` sits outside the dashboard layout (no nav or sign-out) and loads every organisation with no search. Organisation and user rows are not links; there is no org detail. Desktop-only layout, no error or loading boundaries.

### 1.6 Backend reliability and scale

| # | Problem | Where |
|---|---|---|
| B1 | `expireStaleHolds` is a platform-wide unindexed `UPDATE` that runs on list, today, the polled public status and checkout | `payments/lifecycle.ts:25-35` |
| B2 | No timeout on any of 11 outbound `fetch` sites or the Stripe client; a hung Upstash call stalls every public endpoint | `cashfree.ts:67`, `rate-limit.ts:19`, `stripe.ts:13`, … |
| B3 | Confirmation notifications are at-most-once and run inline in the webhook: a crash after the confirm means a charged customer hears nothing | `lifecycle.ts:57-112` |
| B4 | The tRPC handler has no `onError`; nothing in `packages/api` calls Sentry | `api/trpc/[trpc]/route.ts:4-10` |
| B5 | Zoho / FreshBooks / Stripe invoice creation can double-issue on partial failure | `invoicing/issue.ts:188-202,364-366` |
| B6 | Reminder cron is serial, capped at 200 per run, with no deadline or alert | `whatsapp/run-reminders.ts:34-146` |
| B7 | GST turnover sums the catalog price and drops partially refunded bookings | `gst/turnover-db.ts:27,33` |
| B8 | WhatsApp label replies scan the newest 500 reminded bookings across all tenants in JS | `whatsapp/handle-inbound.ts:63-73` |
| B9 | Dashboard reports aggregate in JS over unbounded rows | `router/report.ts:42-151` |
| B10 | Session and membership lookups repeat per procedure in a batch | `trpc.ts:15,76-85` |

Also: missing indexes (hold expiry, reminder scan, invoice by org/date and provider/external id, membership payments, the auth tables, trigram for ILIKE search); the in-memory rate-limit fallback is per-instance; invoices are marked paid locally before the provider confirms; Cashfree subscription webhooks have no freshness check; two separate Cashfree clients; no structured logs or request ids.

---

## 2. Design direction

### 2.1 Subject

UdyamFlow is the appointment book for an Indian small business — a clinic, a salon, a badminton court. *Udyam* means enterprise. The thing every one of these owners already understands is a page of the day divided into times, with names written into it. That page is what the product should look like.

The tenant's own colour is the only strong colour on a booking page, so UdyamFlow's chrome has to stay out of its way.

### 2.2 Tokens

**Colour** — replaces the cream / rust / near-black set.

| Name | Light | Role |
|---|---|---|
| Indigo | `#1B1F4B` | Ink: text, primary buttons in the owner app |
| Marigold | `#F5A300` | UdyamFlow's own brand mark and marketing accent; always a fill under indigo text, never text on white |
| Paper | `#FFFFFF` | Surfaces |
| Mist | `#EEF0F6` | Page background, the "unbooked" time grid |
| Rule | `#C9CDDD` | Control borders (≥3:1 on Paper, fixing the 1.24:1 borders) |
| Leaf / Brick | `#1F7A4D` / `#C2362F` | Success / danger |

Indigo and marigold are taken from the subject's world (indigo dye, the marigold strings hung on a shopfront), and neither collides with the teal, orange, lime or blue tenant presets. Dark mode gets its own derived set, and tenant `accent-soft` gets a dark-aware variant so status chips stop putting light text on a light tint.

**Type** — replaces Inter + Fraunces + JetBrains Mono.

- **Anek Latin** (variable width and weight) for display and for every time and price. The width axis does the work: condensed for the dense time grid, expanded and heavy for headlines. Tabular figures replace the monospace data labels.
- **Mukta** for body and UI text.
- Both are from the same Indian foundry and have Devanagari siblings, so a Hindi interface later is a font swap, not a redesign.
- One scale of eight steps (12 / 14 / 16 / 18 / 22 / 28 / 40 / 64), 12px floor, replacing the 28 ad-hoc sizes. Labels are sentence case; the uppercase tracked default on `Label` goes.
- Tenant fonts keep applying on tenant pages.

**Layout** — left-aligned throughout.

```
Owner app                                   Public booking (phone)
┌──────┬──────────────────────────────┐     ┌────────────────────┐
│ Today│ Sat 6 Dec        + New booking│     │ ◉ Patel Clinic      │
│ Book-│ ┌────┬─────────┬─────────┐   │     │ Consultation · 30m  │
│ ings │ │    │ Dr Patel│ Dr Shah │   │     │ ‹ Sat 6  Sun 7  … › │
│ Cust-│ │ 9  │▓ Meera  │         │   │     │ 9:00  9:30  10:00   │
│ omers│ │ 10 │         │▓ Arjun  │   │     │ 10:30 11:00 11:30   │
│ ──── │ │ 11 │▓ Kabir  │░ hold   │   │     │ Name / Phone        │
│ Sett-│ │ 12 │─ now ───────────── │   │     ├────────────────────┤
│ ings │ └────┴─────────┴─────────┘   │     │ 10:30 · ₹800        │
└──────┴──────────────────────────────┘     │ [Continue to pay]   │
 left rail, grouped settings                 └────────────────────┘
 day grid is the dashboard                    sticky summary bar
```

- The **day grid** is the signature element and the one place boldness is spent. It is the dashboard in the owner app (columns per person or court, bookings as blocks, a "now" line), the hero on the landing page (the real booking component running on demo data, replacing the faux browser window, the fake stat card and the testimonial), and the time picker's visual language on the booking page.
- Everything around it is quiet: border-only surfaces, two radii (controls and containers, both derived from `--radius` on tenant pages), no decorative shadows or washes.

**Motion** — one orchestrated moment: when a booking is confirmed, the chosen slot settles into the confirmation ticket. Otherwise motion only answers an action (dialog, drawer, toast, a row updating). All of it sits behind `prefers-reduced-motion`.

### 2.3 Review against the defaults

- First draft had a warm off-white page and a serif display — the same thing that is being replaced. Changed to white / cool mist and a single variable sans whose width axis carries the personality.
- First draft kept a mono face for times. Changed to tabular figures in the display face.
- First draft had a hero headline plus product screenshot. Changed to the live booking component, because the product's most characteristic thing is that you can book in it.

---

## 3. Implementation plan

Each phase leaves the product shippable and passes `pnpm lint`, `pnpm check-types` and `pnpm test`.

### Phase 0 — Foundations (everything else depends on it)
- `packages/tokens` becomes the single source: colour, type scale, radius, motion. Generate the web `@theme` and the mobile `global.css` from it (ends the drift between the two).
- New fonts, type scale, focus ring, reduced-motion base, icon set (replacing unicode glyphs).
- `packages/ui` primitives: Field, Select, Textarea, Switch, Checkbox, Badge + StatusBadge, Dialog, ConfirmDialog, Drawer, Menu, Tabs, Toast, Skeleton, EmptyState, QueryError, PageHeader, DataList, CopyField, plus one `formatMoney` / `formatTime` (locale-aware 12/24-hour, friendly zone names).
- Root `error.tsx`, `loading.tsx`, skip link, `<main>` landmarks.

### Phase 1 — Reliability (backend)
- Timeouts on all outbound calls; Stripe `timeout`, `maxNetworkRetries`, pinned `apiVersion`.
- Notification outbox table written with the confirm, delivered after the response, swept by cron, with delivery status (B3).
- tRPC `onError` → Sentry, request ids, one structured logger (B4).
- Migration for the missing indexes; scope `expireStaleHolds` (B1).
- Reminder cron: bounded concurrency, deadline, alert when saturated (B6).
- Invoice idempotency and resume (B5); GST turnover on charged amounts (B7); phone-indexed inbound matching (B8); SQL aggregation in reports (B9); per-request session/membership memo (B10).
- Tests for each, in the existing vitest + PGlite harness.

### Phase 2 — Owner app
- Left-rail shell; role resolved on the server (O1); persisted location switcher.
- Settings layout with grouped rail (Business / Booking page / Money / Workspace / You), a `/settings` index, one name per page (O8).
- Day-grid dashboard with actions on each booking.
- Bookings: Upcoming / Past / All, search, location filter, service column, detail drawer, refund dialog, per-row pending state, export (O2, O5–O7).
- Toasts through one mutation helper; ConfirmDialog everywhere; retry on every query error; skeletons in place of "Loading…" (O3, O4, O10).
- Hours editor with time inputs, validation and "copy to all days" (O9).
- Role gating and plain-language states on payments, invoicing, memberships (O11, O12).
- Phone layouts for every table and form (O13, O14); customers pagination; account page.

### Phase 3 — Public booking
- Real `<form>` with inline errors; require phone or email; button named by outcome with a sticky summary bar on phones (P2–P4).
- State persisted across gateway round-trips; free bookings get a confirmation URL (P5).
- "Not taking bookings yet" state; next-available jump; days without availability marked; horizon beyond 14 days (P6).
- Localised times (P7); 44px targets (P9); radio-group semantics; tenant radius applied consistently.
- Success screen with service, price, address, add-to-calendar, manage link; the one motion moment.
- Business address, policy and privacy footer.
- Memberships, pay, checkout and manage-booking pages on the shared tenant shell (P8, P10); customer-facing error copy.

### Phase 4 — Marketing, auth, onboarding
- New identity; landing page built around the live day grid; one sign-up label; pricing as one plan with a timeline and region default; remove the fabricated testimonial and fake metric (P12).
- Booking-link auto-fill fix and live availability check (P1, P13); onboarding steps as forms with a completed state; "Add your first team member" as the primary action on the last step.
- Metadata, OG image, favicon, sitemap corrections.

### Phase 5 — Mobile
- Generated tokens; a shared `Screen` (safe area, keyboard, scroll), `ErrorState`, Card, Chip and Field.
- Focus / app-state / push-driven refetch; pre-permission card for push; workspace-aware push taps (M2, M3, M10).
- Confirmation "couldn't check" state (M1); visible back in the booking flow (M7); 44pt targets (M9); horizon to the server limit (M6); `?source=` passed through.
- Virtualised lists with previous data kept on refresh (M4).

### Phase 6 — Admin
- `/gst` inside the dashboard layout with search and paging; clickable organisations with a detail page; shared primitives; error and loading boundaries.

---

## 4. Decisions needed before building

1. **What "effects" means.** If it is the Effect TypeScript library: the audit's finding is that it pays off in a narrow I/O shell — the Cashfree, Stripe, Zoho, FreshBooks and notification clients, refund and checkout submission, and the reminder cron (about 13 files, ~2.7k of 12.5k lines), giving typed errors, timeouts, retry schedules and spans. It would not help the CRUD routers, the pure slot / GST logic, or the SQL-level correctness code, and Zod should stay at the tRPC boundary because the web and mobile clients infer their types from it. Recommended: adopt it for that shell inside Phase 1, not as a rewrite of all 100 procedures. Note that Effect does not replace the outbox — work still dies with a serverless invocation. If "effects" means motion and visual effects, that is section 2.2.
2. **New identity or keep the current look.** Section 2 replaces the cream / serif / rust identity. The alternative is to keep it and do only the structural and UX work.
3. **Order and scope.** The plan is roughly 150–200 files across three apps. Recommended order is as written (0 → 6), each phase reviewable on its own branch.
