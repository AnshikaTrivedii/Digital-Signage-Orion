# Orion Platform

This repository is the `orion-platform` monorepo for the CMS platform.

> **Looking for the full walkthrough?** See [`PROJECT_GUIDE.md`](./PROJECT_GUIDE.md) for architecture, data model, auth, the asset upload flow, S3 setup, and troubleshooting.

The Android player has been prepared as a separate standalone folder at:

- `/Users/aman/Documents/Coding/orion-android-player`

## Commands

For an isolated PostgreSQL and S3-compatible setup to test Canvas layouts and player media sync, see [the local test stack guide](docs/LOCAL_TEST_STACK.md).

Run these from `/Users/aman/Documents/Coding/Digital-Signage-Orion`.

```bash
npm install
npm run dev:web
npm run dev:api
npm run dev:worker
```

Useful scripts:

```bash
npm run build:web
npm run build:api
npm run build:worker
npm run lint:web
```

## Render API configuration

The development API uses the Docker image in `render.yaml`, which runs with
`NODE_ENV=production`. In the Render service's **Environment** settings, set
`CORS_ORIGINS` to the comma-separated frontend origins that call this API, then
choose **Save and deploy**. Each origin must use HTTPS and have no path or
trailing slash, for example `https://dashboard.example.com,https://staff.example.com`.
Use the frontend addresses, not the API's Render address. Include each required
hostname explicitly; wildcards are not supported.

`ORION_ENV=development` does not change this requirement. Missing `CORS_ORIGINS`
stops startup; HTTP origins and origins with paths fail validation. The HTTP
localhost values in `apps/api/.env.example` are for the local Node development
server. The Blueprint includes the CMS and staff portal's Netlify origins;
existing services not managed by that Blueprint must also have the variable set
in their Environment settings.

## Structure

```text
apps/
  web/
  api/
  worker/
packages/
  types/
  sdk/
  config/
  ui/
prisma/
```

## Notes

- `apps/web` is the current Next.js dashboard.
- `apps/api` is now wired as a NestJS app scaffold.
- `apps/api/legacy` keeps the old Express/Mongo prototype for reference during migration.
- `apps/worker` is reserved for BullMQ/background processing.
- `fix_ui.js` remains as a local helper script for the dashboard codebase.

## Auth & tenancy (Prisma)

The data model in `prisma/schema.prisma` separates **platform** users from **tenant** users:

| Concept | Model | Purpose |
|--------|--------|--------|
| Platform account | `User` with `platformRole` | Internal operators: `SUPER_ADMIN`, `PLATFORM_ADMIN`, `SALES`, `SUPPORT`. No org required for elevated UI. |
| Tenant | `Organization` | Customer / signage account (`DRAFT` → `ACTIVE`). Unique `slug`. |
| Membership | `OrganizationMembership` | Links a `User` to one org with `OrganizationRole` (`ORG_ADMIN`, `MANAGER`, `CONTENT_EDITOR`, `ANALYST_VIEWER`) and `MembershipStatus`. |
| Feature ACL | `MembershipFeaturePermission` | Per-membership `FeatureKey` + `FeatureAccessLevel` (`NONE` … `CONTROL`). The web app falls back to role defaults when a feature has no row. |
| Invite | `Invitation` | Pending org invites with token; acceptance creates/updates user + membership (`POST /api/auth/accept-invitation`). |

**API routes** (global prefix `/api`): `POST /api/auth/bootstrap/super-admin` (first super admin only), `POST /api/auth/login`, `GET /api/auth/me`, plus organization/member endpoints in `organizations` and `users` modules.

## Demo data (local seed)

With PostgreSQL running and `DATABASE_URL` set (copy `apps/api/.env.example` → `apps/api/.env`), apply the schema and seed demo users:

```bash
npm install
npx prisma db push
npm run db:seed
```

Default password for **all** seeded accounts (override with `ORION_SEED_PASSWORD`):

- **`OrionDemo!2026`**

| Email | Role |
|-------|------|
| `superadmin@demo.local` | Platform `SUPER_ADMIN` |
| `acme-admin@demo.local` | Org admin (`ORG_ADMIN`) — *Acme Digital Signage (Demo)* |
| `acme-manager@demo.local` | `MANAGER` |
| `acme-editor@demo.local` | `CONTENT_EDITOR` |
| `acme-analyst@demo.local` | `ANALYST_VIEWER` |

Organization slug: **`acme-demo`** (active). Re-running the seed updates passwords and syncs memberships (idempotent).
