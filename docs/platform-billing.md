# Platform API and billing operations

All staff endpoints live under `/api/platform`. The customer and Android routes are retained. Staff login uses `/api/platform/auth/login`; its `aud=orion-platform` tokens are valid only on explicitly marked platform controllers. API guards reload the user role/status from PostgreSQL for every authenticated request. SALES/SUPPORT no longer receive an ORG_ADMIN context just by supplying an organization header; genuine organization memberships still apply to legacy customer sessions.

Billing models live in the existing Prisma schema and database. Migrations are additive. No customer is enrolled or charged automatically. Plan versions are immutable. Amounts use integer minor units and an explicit ISO currency. The application does not issue tax invoices, store cards, or support live checkout yet.

`POST /platform/billing/plans` creates `{code,version,name,currency,amountMinor,interval,deviceLimit?,features?}`. Intervals: MANUAL/MONTH/YEAR. Feature values are booleans. `POST /platform/billing/subscriptions` explicitly enrolls `{organizationId,planId,status:ACTIVE|TRIALING,reason}`. The selected plan's device allowance is applied atomically; an allowance below current usage is rejected. `PATCH /platform/billing/subscriptions/:id` supports manual status, cancellation scheduling, and device-limit override with a nonempty reason. Provider lifecycle cannot be changed manually. Canceled subscriptions are retained as history; another current subscription may be assigned. PostgreSQL enforces one current subscription per organization.

Organization status and existing playback are never changed by billing states. Cancellation retains the current device allowance. Manual `cancelAtPeriodEnd` is an administrative record, not an automated scheduler. This is deliberate until provider, grace-period, tax and self-service requirements are selected. Legacy organization quota edits update the current subscription allowance too, with an audit event. All quota writers lock the same Organization row.

GET `/platform/billing/{plans,subscriptions,invoices,payments,events,audit}` exposes staff views; invoice/payment/event/audit lists return the newest 200 records; subscription history is complete. SUPER_ADMIN and PLATFORM_ADMIN write billing; SALES/SUPPORT read only. No browser redirect endpoint changes billing state.

## Local test provider

Never enable this adapter on a production deployment. It is disabled whenever NODE_ENV or ORION_ENV is `production`, even if the flag is true.

Set `ORION_BILLING_TEST_ENABLED=true` and a random `ORION_BILLING_TEST_SECRET` of at least 32 characters. Configure trusted authoritative fixtures in `ORION_BILLING_TEST_SNAPSHOTS`:

```json
{"account_demo:sub_demo":{"subscriptionRef":"sub_demo","customerRef":"customer_demo","status":"ACTIVE","currentPeriodStart":"2026-12-01T00:00:00Z","currentPeriodEnd":"2027-01-01T00:00:00Z","cancelAtPeriodEnd":false,"invoices":[{"id":"invoice_demo","status":"PAID","currency":"INR","amountDueMinor":5000,"amountPaidMinor":5000,"payments":[{"id":"payment_demo","status":"SUCCEEDED","amountMinor":5000}]}]}}
```

Those are test fixture amounts, not proposed Orion pricing. Use a matching INR test plan. Bind a TEST subscription through the authenticated API by adding `mode:TEST`, `providerAccountRef:account_demo`, `providerCustomerRef:customer_demo`, `providerSubscriptionRef:sub_demo` to its creation request. The staff portal BFF forwards these same fields; no browser bearer token is needed.

After starting the local API, run:

```sh
npm run billing:test-event -- --event event_demo --account account_demo --subscription sub_demo
```

The helper signs exact raw bytes using the shared test secret and sends them to `/api/platform/billing/webhooks/test`. It refuses non-local API hosts. Signatures expire after five minutes. Webhook requests cannot provide authoritative subscription/invoice/payment state: the adapter reads trusted fixtures instead.

Events are verified before persistence. Provider/account/environment/event IDs are unique. Processing locks receipts and the owning organization, fetches authoritative provider state, and commits invoice/payment/subscription/audit writes and the processed receipt together. Concurrent duplicates have one effect. Failures persist a bounded error and attempt count; retry the same signed event with a fresh timestamp. Reusing an event ID with different content is rejected. Cross-customer/invoice/payment reference collisions roll back processing.

## Reconciliation and monitoring

Administrators can use `POST /api/platform/billing/subscriptions/:id/reconcile` or, after building the API:

```sh
npm run billing:reconcile -- --actor-email admin@example.com --subscription SUBSCRIPTION_DATABASE_ID
npm run billing:reconcile -- --actor-email admin@example.com --all
```

The CLI requires an active administrator for audit attribution. `--all` processes current provider-managed subscriptions. Reconciliation applies authoritative state and retries up to 100 pending/failed events for that subscription. A failed reconciliation exits nonzero. Manual subscriptions and unconfigured providers reject reconciliation. Investigate FAILED events and old `lastReconciledAt` values in the staff portal. Do not mark payments paid based on a checkout redirect.

Before implementing a real provider adapter, obtain provider, billing country, currency, tax requirements, customer self-service choices, and delinquency/grace-period rules. Replace signature verification/fetch/checkout with that provider's maintained SDK, keep production/test credentials distinct, and run provider sandbox tests. Keep webhook event identifiers, account mapping, transaction boundaries and reconciliation behavior unchanged.

## Verification

Use PostgreSQL 17 on localhost with an isolated database named `orion_platform_test`. Never point tests at customer data. Set both DATABASE_URL and ORION_TEST_DATABASE_URL to that database, generate Prisma, apply migrations, then run `npm run test:platform`. The test runner rejects non-local hosts and any other database name. Existing player/layout/location/schedule tests should also pass. Production CI provisions a disposable PostgreSQL service and gates deployment on these checks plus all app builds.
