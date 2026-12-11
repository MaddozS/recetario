# KitchCalc (Recetario)

**English** | [Español](./README.es.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node: >=22.21.0](https://img.shields.io/badge/node->=22.21.0-brightgreen.svg)](package.json)
[![pnpm: >=10.34.0](https://img.shields.io/badge/pnpm->=10.34.0-orange.svg)](package.json)

**Recipe costing calculator, ingredient inventory, and production planner for food businesses.**

---

## What is KitchCalc?

KitchCalc is a web application designed for food entrepreneurs — home bakers, pastry chefs, caterers, food trucks, and small-batch food producers — who need to know the **real cost** of every recipe and set profitable menu prices without relying on fragile spreadsheets or guesswork.

### What problem does it solve?

Small food businesses often calculate costs from memory or outdated spreadsheets, overlooking unit conversions, operating overhead, and packaging or batch variations. As a result, it is easy to underprice products and lose money on every sale.

KitchCalc makes every calculation transparent and traceable: you register ingredients with their purchase price and package size, build recipes with exact quantities and operating costs, and KitchCalc automatically computes unit costs, profit margins, and suggested sale prices across multiple selling formats.

---

## Key Features

- **Ingredient Inventory**
  - Track ingredients with purchase price, purchase quantity, measurement units (with automatic conversions), brand, and supplier.
  - Automatic cost-per-unit calculation.
  - Referential protection: prevents deleting an ingredient currently used in recipes so historical costings never break.
- **Recipe Costing & Presentations**
  - Build recipes with ingredients, categories, instructions, desired profit margin, and fixed/operating costs (percentage or fixed amount; per batch, per unit, or per hour of labor).
  - Model multiple **presentations per batch** (e.g., individual piece, box of 6, whole cake, wholesale vs. retail) with independent sale prices and real-time margin breakdown.
  - Duplicate recipes to quickly create product variations.
- **Production Planner**
  - Select multiple recipes and target batch/unit quantities to calculate consolidated ingredient requirements and total production cost for a run.
- **Multi-Tenant Accounts & Billing**
  - Email/password and Google OAuth authentication, email verification, password reset, and strict per-user data isolation.
  - Light/dark theme and customizable accent colors.
  - Tiered plans (Free, Basic, Pro) with server-enforced limits and Stripe Checkout / Customer Portal integration.

---

## Architecture & Tech Stack

**pnpm** monorepo with two apps targeting **Cloudflare Workers**:

| App        | Stack                                         | Role                                                             |
| ---------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `apps/web` | Nuxt 4 + Vue 3 on Nitro (`cloudflare_module`) | SSR, routing, SEO, UI, and same-origin `/api/**` relay           |
| `apps/api` | Hono + Better Auth + Prisma (PostgreSQL)      | Authority: validation, auth, CSRF, plan limits, Stripe, and data |

```text
apps/
├─ api/                 # Hono Worker (auth, CSRF, plan limits, Stripe, Prisma)
└─ web/                 # Nuxt 4 frontend (thin client of the API; never imports Prisma)
   ├─ app/              # pages, layouts, components/ui, features, composables, utils
   ├─ server/           # Nitro: /api/** relay, session bootstrap, SEO routes
   ├─ shared/           # shared pure utilities (#shared/*)
   ├─ test/             # Vitest (unit, nuxt) + Playwright (e2e with API stub)
   └─ wrangler.jsonc    # Cloudflare Worker config per environment
packages/
├─ auth/                # Better Auth setup, password rules, CSRF helpers, email transport
├─ config/              # Shared TypeScript / Prettier / env configs
├─ db/                  # Prisma schema, migrations, pure tenant-scoped CRUD, seeds
├─ stripe/              # Stripe API helpers, plan catalog, feature gating, offline mode
└─ types/               # Shared Zod schemas and TypeScript contracts
```

---

## Requirements

- **Node.js** `>= 22.21.0`
- **pnpm** `>= 10.34.0` (compatible with `10.34` and `11.x`)
- **PostgreSQL** running locally (PostgreSQL 17 recommended, e.g., on macOS: `brew install postgresql@17 && brew services start postgresql@17`)

---

## Local Setup (100% Offline-Ready)

The entire local development workflow works **without internet access** (no Neon, Stripe, Resend, or Google OAuth required).

1. **Clone and install dependencies:**

   ```sh
   git clone https://github.com/MaddozS/recetario.git
   cd recetario
   pnpm install
   ```

2. **Generate Prisma clients:**

   Generated clients (`packages/db/prisma/generated*`) are gitignored; generate them before running migrations, tests, or dev servers:

   ```sh
   pnpm --filter @recetario/db generate
   ```

3. **Configure environment variables:**

   Copy `.env.example` to `.env` in the repository root (do not use `.env.local`):

   ```sh
   cp .env.example .env
   ```

   Edit `.env` and verify:
   - `DATABASE_URL`: point to your local PostgreSQL instance:
     - macOS with Homebrew (`trust` auth, no password):
       `DATABASE_URL="postgresql://<your-macos-user>@localhost:5432/kitchcalc_local?schema=public"`
     - Standard user/password:
       `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kitchcalc_local?schema=public"`
   - `BETTER_AUTH_SECRET`: at least 32 characters (you can generate one with `openssl rand -base64 32`; the example value works locally).
   - `OFFLINE_MODE="true"` and `STRIPE_OFFLINE="true"` are enabled by default in `.env.example`.

   > **Note:** running `pnpm dev` or `pnpm db:setup:local` automatically syncs the root `.env` to `apps/web/.dev.vars` and `apps/api/.dev.vars`.

4. **Create the local database, run migrations, and seed demo accounts:**

   ```sh
   pnpm db:setup:local
   ```

   This validates that `DATABASE_URL` points to `localhost`/`127.0.0.1`, creates the database if missing, applies Prisma migrations, seeds the offline plan catalog, and creates 3 verified demo accounts preloaded with sample recipes and ingredients:

   | Plan  | Email                   | Password    | Includes                                           |
   | ----- | ----------------------- | ----------- | -------------------------------------------------- |
   | Pro   | `pro@kitchcalc.local`   | `Test1234!` | All features + 10 recipes and 38 ingredients       |
   | Basic | `basic@kitchcalc.local` | `Test1234!` | Duplicate + production planner up to 3 recipes (5) |
   | Free  | `free@kitchcalc.local`  | `Test1234!` | Free limits + upgrade prompts (3 recipes)          |
   - Reset demo accounts' sample data from scratch: `pnpm db:setup:local -- --reset`.
   - In offline mode, Stripe checkout/portal actions display a controlled notice, and email verification / password reset links are printed directly in the API console (`[EMAIL STUB] Action URL: ...`).

5. **Start the development servers:**

   ```sh
   pnpm dev
   ```

   - Web (Nuxt): `http://localhost:4321`
   - API (Hono / Wrangler): `http://localhost:8787`

### Optional: External Services (Stripe / Resend / Google OAuth)

To test real payments, transactional emails, or Google Sign-In locally:

1. Set `OFFLINE_MODE="false"` and `STRIPE_OFFLINE="false"` in `.env`.
2. Fill in `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`.
3. Sync prices from Stripe with `pnpm --filter @recetario/db seed:plans`.

---

## Running Tests

> **Prerequisites:** `pnpm install` and `pnpm --filter @recetario/db generate`.
> Neither unit/component tests nor E2E tests require internet access or a running PostgreSQL instance — they run against mocks and an in-memory API stub.

### Full test suite (all workspaces)

```sh
pnpm test
```

### Unit & component tests by workspace (Vitest)

| Scope                      | Command                                                               |
| -------------------------- | --------------------------------------------------------------------- |
| API (`apps/api`)           | `pnpm --filter @recetario/api test`                                   |
| Web full (`unit` + `nuxt`) | `pnpm --filter @recetario/web test`                                   |
| Web unit only (Node)       | `pnpm --filter @recetario/web exec vitest run --project unit`         |
| Web Nuxt only (UI/SSR)     | `pnpm --filter @recetario/web exec vitest run --project nuxt`         |
| Single test file (Web)     | `pnpm --filter @recetario/web exec vitest run test/unit/csrf.spec.ts` |
| Database (`packages/db`)   | `pnpm --filter @recetario/db test`                                    |
| Auth (`packages/auth`)     | `pnpm --filter @recetario/auth test`                                  |
| Stripe (`packages/stripe`) | `pnpm --filter @recetario/stripe test`                                |

> **Tip:** if `WEB_ORIGIN`, `BETTER_AUTH_URL`, or `PUBLIC_APP_URL` are exported in your shell, unset them when running API tests:
> `env -u WEB_ORIGIN -u BETTER_AUTH_URL -u PUBLIC_APP_URL pnpm --filter @recetario/api test`

### End-to-End tests (Playwright)

E2E tests run a Node build of `apps/web` against the deterministic API stub (`apps/web/test/e2e/support/stub-api.mjs` on `:8788`), with no database or external network required.

```sh
# First time only: install Playwright browsers
pnpm --filter @recetario/web exec playwright install chromium firefox webkit

# Full suite (Chromium + Firefox/WebKit smoke tests)
pnpm --filter @recetario/web test:e2e

# Chromium only
pnpm --filter @recetario/web exec playwright test --project=chromium
```

### Quality checks

```sh
pnpm lint                                      # ESLint across workspaces
pnpm type-check                                # Type-check entire monorepo
pnpm --filter @recetario/web type-check        # nuxt typecheck
pnpm build                                     # Production build (Turbo)
pnpm --filter @recetario/web wrangler:dry-run  # Cloudflare Worker dry-run
pnpm format                                    # Format with Prettier
```

---

## Common Commands

| Command                                                  | Description                                           |
| -------------------------------------------------------- | ----------------------------------------------------- |
| `pnpm dev`                                               | Run Web (`:4321`) + API (`:8787`) via Turbo           |
| `pnpm dev:web` / `pnpm dev:api`                          | Run only Web or only API                              |
| `pnpm db:setup:local`                                    | Create local DB, apply migrations, seed offline users |
| `pnpm db:setup:local -- --reset`                         | Reset sample recipes/ingredients for demo accounts    |
| `pnpm --filter @recetario/db generate`                   | Regenerate Prisma clients                             |
| `pnpm --filter @recetario/db migrate -- --name <change>` | Create a new migration after editing `schema.prisma`  |
| `pnpm --filter @recetario/db studio`                     | Open Prisma Studio                                    |
| `pnpm test`                                              | Run Vitest across all workspaces                      |
| `pnpm --filter @recetario/web test:e2e`                  | Run Playwright E2E suite                              |
| `pnpm build` / `pnpm lint` / `pnpm type-check`           | Build, lint, and type-check the monorepo              |
| `pnpm format`                                            | Format codebase with Prettier                         |

---

## Contributing

Contributions are welcome! See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for local workflow, branch naming, and PR guidelines.

---

## License & Trademark

This project is open-source software licensed under the **MIT License**. See [`LICENSE`](./LICENSE) for details.

> **Trademark Notice:** The name **KitchCalc**, its logo, brand identity, and associated domain names are the exclusive property of the author and are not covered by the software license.
