# Effect in `@udyamflow/api`

We use [Effect](https://effect.website) v4 (`effect@4.1.5`) for one job: calls to
outside providers and the workflows built on them. These calls need timeouts,
retries that are safe to repeat, and errors the caller can't ignore. The rest of
the API is plain async TypeScript and stays that way.

## What runs on Effect

| Area | File | Why |
|---|---|---|
| HTTP transport | `@udyamflow/notifications/effect` → `http.ts` | One place for timeouts, retries, spans and call logs |
| Cashfree PG + Subscriptions | `effect/cashfree.ts`, `cashfree.ts`, `memberships/cashfree-subscriptions.ts` | Typed status mapping; the 409 on a create is adopted, not raised |
| Email / SMS / WhatsApp | `@udyamflow/notifications` → `Notifier` | Per-channel typed outcomes for the outbox |
| Customer notices | `notify.ts` | Channels run concurrently, each with a 15s timeout |
| Staff push | `push.ts` | Expo errors are typed, so the outbox can retry them |
| Refunds | `payments/refunds.ts` | A definitive rejection (release the reservation) is told apart from an unconfirmed failure (keep it, reconcile later) in the type |
| Checkout | `payments/checkout.ts` | Retire the attempt on rejection; adopt an existing Cashfree order on 409 |
| Outbox delivery | `outbox.ts` | Bounded concurrency (5), per-row outcome, never fails |
| Reminder run | `whatsapp/run-reminders.ts` | `Effect.forEach` with concurrency 5 and a deadline |

## What stays off Effect (on purpose)

- CRUD routers and Zod schemas.
- Pure logic: `lib/slots`, `gst/*`, `export/*`.
- The booking state machine: the compare-and-set SQL in `payments/lifecycle.ts`
  and `memberships/credits.ts`. These are single statements whose correctness
  depends on the `WHERE` clause, and Effect adds nothing there.
- `packages/db` and `packages/auth`.

Effect programs call into this code through `Effect.promise` (for code that
throws only on bugs) or `Effect.tryPromise` (when a throw is an expected
failure).

## Pieces

- **`errors.ts`**: the typed failures, all `Data.TaggedError`.
  - `ProviderRejected`: a 4xx other than 409/429. Definitive: don't retry.
  - `ProviderConflict`: a 409. Usually "already exists".
  - `ProviderUnavailable`: a timeout, a network error, 429 or 5xx. The outcome is
    unknown.
  - `ProviderNotConfigured`: missing keys.
  - `NotFound` and `Conflict`: domain errors.

  `errorForStatus` maps an HTTP status to one of these.
- **`http.ts`**: the `Http` service. Each request has a timeout (8s by
  default); a timeout aborts the underlying fetch. Retries (2 by default, with
  jittered exponential backoff) happen only when a repeat is safe: GET/HEAD, or
  a request that carries an idempotency key. They cover timeouts, network
  errors, 429 and 5xx. Every status comes back as a response, and providers
  decide what each status means. Calls are logged as `http.call`. `fetch` is
  read at call time, so tests that stub `globalThis.fetch` still work.
- **`cashfree.ts`**: the `Cashfree` service, a transport over `Http` that adds
  credentials, API version and host, and maps errors.
- **`runtime.ts`**: `AppLayer = Cashfree + Notifier` on top of `Http`.
  `appRuntime()` is a lazy `ManagedRuntime` that is never disposed; the
  services hold no resources.
- **`boundary.ts`**: where Effect meets the rest of the app.
  - `runProcedure(effect)` is for tRPC procedures. It maps the typed failure
    with `toTRPCError` and rethrows defects (including a `TRPCError` thrown by
    plain code inside the program) unchanged.
  - `runBackground(effect, label)` is for webhooks, cron and `after()`. It
    never throws, returns the `Exit`, and logs failures.

### Error mapping (`toTRPCError`)

| Typed error | tRPC code |
|---|---|
| `ProviderRejected` 401/403 | `PRECONDITION_FAILED` (our credentials or setup) |
| `ProviderRejected` other | `BAD_REQUEST` |
| `ProviderConflict` | `CONFLICT` |
| `ProviderUnavailable` | `BAD_GATEWAY`, "<provider> is not responding. Please try again." |
| `ProviderNotConfigured` | `PRECONDITION_FAILED` |
| `NotFound` | `NOT_FOUND` |
| `Conflict` | `CONFLICT` |

The mapping is exhaustive. A new tag won't compile until it has a case.

`BAD_GATEWAY` goes to Sentry at warning level, and `INTERNAL_SERVER_ERROR`
as an error (see `apps/web/app/api/trpc/[trpc]/route.ts`).

### Promise wrappers keep the old API

Existing callers and tests use Promise functions such as `sendEmail`,
`cashfreeRefund`, `submitRefund`, `notifyConfirmed`, `notifyStaff` and
`deliverOutbox`. Each one now runs its `*Effect` counterpart. Where callers
check error classes, the typed errors are mapped back. For example, Cashfree
failures still surface as `CashfreeError` / `CashfreeApiError`, with status 0
for a timeout. Notification wrappers never throw.

## Adding a provider

1. Write `fooEffect(http, args): Effect<Result, ProviderCallError>` that sends
   requests through `http.request({ provider: 'foo', ... })`. Pass an
   `idempotencyKey` whenever the provider accepts one; that is what makes the
   request retryable.
2. Map non-2xx statuses with `errorForStatus({ provider, status, message })`.
   Map a provider-specific status only when it has its own meaning (for
   example, Cashfree's 404 on a refund lookup means "none yet").
3. If more than one program needs it, make it a `Context.Service` with a `Live`
   layer that requires `Http`, and add it to `AppLayer`.
4. Keep a Promise wrapper if non-Effect code calls it.
5. Test with `makeHttp({ fetch, retryBaseMs: 1 })` or `HttpLive({ fetch })`
   and a scripted fetch. For notifications, use `NotifierTest(sent, fail)`.

## Deviation from the original plan

The plan put `http.ts` and the provider errors in this package. They live in
`@udyamflow/notifications/effect` instead, because `notifications` can't
depend on `api` and its senders need the same transport and errors. This
folder re-exports them, so `../effect/errors` and `../effect/http` work as
planned. `appHttp` / `AppHttpLive` add the API's structured logging.

## v4 notes

These APIs were checked against the installed `.d.ts`, not v3 docs:

- Services: `Context.Service<Self, Shape>()('id')`.
- Timeouts: `Effect.timeout` fails with `Cause.TimeoutError`;
  `Effect.timeoutOrElse({ duration, orElse })`.
- Results: `Effect.all(record, { mode: 'result' })` returns `Result` values,
  read with `.success` / `.failure`; `Effect.result` does the same for one
  effect.
- Failed exits: `runPromise` rejects with the squashed failure (the tagged
  error itself). Use `runPromiseExit` together with `Cause.findErrorOption`
  when defects must stay distinct.
