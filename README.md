# KitchCalc (Recetario)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node: >=22.21.0](https://img.shields.io/badge/node->=22.21.0-brightgreen.svg)](package.json)
[![pnpm: >=10.34.0](https://img.shields.io/badge/pnpm->=10.34.0-orange.svg)](package.json)

Costeo de recetas, inventario de ingredientes y planificador de producción para negocios gastronómicos.

Monorepo **pnpm** con dos apps sobre **Cloudflare Workers**:

| App        | Stack                                            | Rol                                                                     |
| ---------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `apps/web` | Nuxt 4 + Vue 3 sobre Nitro (`cloudflare_module`) | SSR, routing, SEO, UI y relay same-origin `/api/**`                     |
| `apps/api` | Hono + Better Auth + Prisma (PostgreSQL)         | Autoridad: validación, autorización, CSRF, límites de plan y mutaciones |

El web es un cliente delgado del API: no importa Prisma ni `@recetario/db`. El detalle de la arquitectura y las convenciones vive en [`AGENTS.md`](./AGENTS.md); el despliegue, en [`DEPLOY.md`](./DEPLOY.md).

---

## Requisitos

- **Node.js** `>= 22.21.0`
- **pnpm** `>= 10.34.0` (compatible con `10.34` y `11.x`)
- **PostgreSQL** local corriendo en tu máquina (recomendado PostgreSQL 17, p. ej. con Homebrew: `brew install postgresql@17 && brew services start postgresql@17`)

---

## Setup desde cero (para un desarrollador nuevo)

Sigue estos pasos después de clonar o descargar el repositorio. Todo el flujo local funciona **sin conexión a internet** (sin Neon, Stripe, Resend ni Google OAuth).

1. **Clonar e instalar dependencias:**

   ```sh
   git clone <url-del-repositorio>
   cd recetario
   pnpm install
   ```

2. **Generar los clientes de Prisma:**

   Los clientes generados (`packages/db/prisma/generated*`) están ignorados en git; este paso es necesario antes de correr migraciones, tests o levantar la app:

   ```sh
   pnpm --filter @recetario/db generate
   ```

3. **Configurar variables de entorno:**

   Copia el archivo de ejemplo a `.env` en la raíz (no uses `.env.local`):

   ```sh
   cp .env.example .env
   ```

   Edita `.env` y verifica:
   - `DATABASE_URL`: apunta a tu PostgreSQL local:
     - macOS con Homebrew (autenticación `trust` sin contraseña):
       `DATABASE_URL="postgresql://<tu-usuario-macos>@localhost:5432/kitchcalc_local?schema=public"`
     - Usuario y contraseña estándar:
       `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kitchcalc_local?schema=public"`
   - `BETTER_AUTH_SECRET`: secreto de al menos 32 caracteres (puedes generar uno con `openssl rand -base64 32`; el de ejemplo sirve para pruebas locales).
   - `OFFLINE_MODE="true"` y `STRIPE_OFFLINE="true"`: ya vienen activos en `.env.example` para trabajar sin internet ni servicios externos.

   > **Nota:** al ejecutar `pnpm dev` (o `pnpm db:setup:local`), el `.env` de la raíz se sincroniza automáticamente con `apps/web/.dev.vars` y `apps/api/.dev.vars`.

4. **Crear la base de datos local, aplicar migraciones y sembrar cuentas de prueba:**

   ```sh
   pnpm db:setup:local
   ```

   Este comando valida que `DATABASE_URL` sea local (`localhost`/`127.0.0.1`), crea la base de datos si no existe, aplica todas las migraciones (`prisma migrate deploy`), siembra el catálogo local de planes sin tocar Stripe y crea 3 cuentas de prueba verificadas con recetas e ingredientes de ejemplo:

   | Plan  | Email                   | Contraseña  | Qué incluye                                         |
   | ----- | ----------------------- | ----------- | --------------------------------------------------- |
   | Pro   | `pro@kitchcalc.local`   | `Test1234!` | Todas las funciones + 10 recetas y 38 ingredientes  |
   | Basic | `basic@kitchcalc.local` | `Test1234!` | Duplicar + planificador hasta 3 recetas (5 recetas) |
   | Free  | `free@kitchcalc.local`  | `Test1234!` | Límites Free + prompts de upgrade (3 recetas)       |
   - Para regenerar desde cero los datos de las cuentas de prueba: `pnpm db:setup:local -- --reset`.
   - En modo offline, los botones de checkout y portal de Stripe muestran un aviso controlado sin romper la aplicación; si registras una cuenta nueva o pides restablecer contraseña, el enlace completo se imprime en la consola del API (`[EMAIL STUB] Action URL: ...`).

5. **Iniciar los servidores de desarrollo:**

   ```sh
   pnpm dev
   ```

   - Web (Nuxt): `http://localhost:4321`
   - API (Hono / Wrangler): `http://localhost:8787`

   En desarrollo, el relay `/api/**` del web cae a HTTP contra `INTERNAL_API_URL` (`http://localhost:8787`): el service binding `API` solo existe en el Worker desplegado.

### Uso opcional con servicios externos (Stripe / Resend / Google OAuth)

Si quieres probar pagos reales, envío de correos o login con Google en local con internet:

1. En `.env`, cambia `OFFLINE_MODE="false"` y `STRIPE_OFFLINE="false"`.
2. Completa `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.
3. Sincroniza el catálogo de precios desde Stripe con `pnpm --filter @recetario/db seed:plans`.

---

## Cómo correr los tests

> **Prerrequisito:** haber ejecutado `pnpm install` y `pnpm --filter @recetario/db generate`.
> Ninguna suite de tests (ni unitarios ni e2e) requiere internet ni PostgreSQL encendido: usan mocks y un stub HTTP en memoria para el API.

### Suite completa (todos los workspaces)

```sh
pnpm test
```

### Tests unitarios y de componentes por workspace (Vitest)

| Alcance                        | Comando                                                               |
| ------------------------------ | --------------------------------------------------------------------- |
| API (`apps/api`)               | `pnpm --filter @recetario/api test`                                   |
| Web completo (`unit` + `nuxt`) | `pnpm --filter @recetario/web test`                                   |
| Web solo unitarios (Node)      | `pnpm --filter @recetario/web exec vitest run --project unit`         |
| Web solo Nuxt (UI/SSR)         | `pnpm --filter @recetario/web exec vitest run --project nuxt`         |
| Un archivo específico (Web)    | `pnpm --filter @recetario/web exec vitest run test/unit/csrf.spec.ts` |
| Persistencia (`packages/db`)   | `pnpm --filter @recetario/db test`                                    |
| Auth (`packages/auth`)         | `pnpm --filter @recetario/auth test`                                  |
| Stripe (`packages/stripe`)     | `pnpm --filter @recetario/stripe test`                                |

> **Tip:** si tienes `WEB_ORIGIN`, `BETTER_AUTH_URL` o `PUBLIC_APP_URL` exportadas en tu shell, límpialas al correr los tests del API:
> `env -u WEB_ORIGIN -u BETTER_AUTH_URL -u PUBLIC_APP_URL pnpm --filter @recetario/api test`

### Tests End-to-End (Playwright)

Los e2e levantan un build Node de `apps/web` apuntando al stub determinista del API (`apps/web/test/e2e/support/stub-api.mjs` en `:8788`), sin base de datos ni red externa.

1. **Primera vez** (descargar navegadores; requiere internet esa única vez):

   ```sh
   pnpm --filter @recetario/web exec playwright install chromium firefox webkit
   ```

2. **Ejecutar la suite e2e:**

   ```sh
   # Suite completa en Chromium + smoke en Firefox y WebKit
   pnpm --filter @recetario/web test:e2e

   # Solo Chromium
   pnpm --filter @recetario/web exec playwright test --project=chromium

   # Un spec específico
   pnpm --filter @recetario/web exec playwright test test/e2e/journey.spec.ts
   ```

### Validaciones de calidad (lint, tipos, build y Worker)

```sh
pnpm lint                                      # ESLint en workspaces configurados
pnpm type-check                                # Type-check de todo el monorepo
pnpm --filter @recetario/web type-check        # nuxt typecheck
pnpm build                                     # Build de producción (Turbo)
pnpm --filter @recetario/web wrangler:dry-run  # Dry-run del Worker con wrangler.jsonc
pnpm format                                    # Formatear con Prettier
```

---

## Comandos frecuentes

| Comando                                                  | Acción                                                      |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `pnpm dev`                                               | Web `localhost:4321` + API `localhost:8787` (Turbo)         |
| `pnpm dev:web` / `pnpm dev:api`                          | Levanta solo Web o solo API                                 |
| `pnpm db:setup:local`                                    | Crea BD local, aplica migraciones y siembra cuentas offline |
| `pnpm db:setup:local -- --reset`                         | Reinicia recetas e ingredientes de las cuentas de prueba    |
| `pnpm --filter @recetario/db generate`                   | Regenera los clientes de Prisma                             |
| `pnpm --filter @recetario/db migrate -- --name <cambio>` | Crea una nueva migración tras editar `schema.prisma`        |
| `pnpm --filter @recetario/db studio`                     | Abre Prisma Studio                                          |
| `pnpm test`                                              | Corre Vitest en todos los workspaces                        |
| `pnpm --filter @recetario/web test:e2e`                  | Corre Playwright (chromium + smoke firefox/webkit)          |
| `pnpm build` / `pnpm lint` / `pnpm type-check`           | Build, lint y chequeo de tipos de todo el monorepo          |
| `pnpm format`                                            | Prettier de todo el proyecto                                |

---

## Estructura

```text
apps/
├─ api/                 # Hono Worker (auth, CSRF, límites, Stripe, Prisma)
└─ web/                 # Nuxt 4
   ├─ app/              # pages, layouts, components/ui, features, composables, utils
   ├─ server/           # Nitro: relay /api/**, bootstrap de sesión, rutas SEO
   ├─ shared/           # utilidades puras compartidas (#shared/*)
   ├─ test/             # Vitest (unit, nuxt) + Playwright (e2e, stub del API)
   └─ wrangler.jsonc    # artefacto Nitro (.output/**) por entorno
packages/
├─ auth/  ├─ config/  ├─ db/  ├─ stripe/  └─ types/
```

---

## Datos por usuario

Ingredientes y recetas se consultan y guardan por usuario autenticado. Para que una cuenta local vea el dataset semilla, define una de estas variables de entorno con esa cuenta:

- `RECIPES_STATIC_OWNER_EMAIL`
- `RECIPES_STATIC_OWNER_ID`

---

## Documentación y Contribución

- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — guía de contribución, ramas y estándares de código.
- [`AGENTS.md`](./AGENTS.md) — arquitectura, convenciones y gotchas.
- [`DEPLOY.md`](./DEPLOY.md) — Cloudflare Workers, migraciones, secrets y rollback.
- [`CONTEXT.md`](./CONTEXT.md) — glosario del dominio culinario y de costeo.
- [`DESIGN.md`](./DESIGN.md) — tokens semánticos, diseño y accesibilidad.
- [`docs/README.md`](./docs/README.md) — mapa de documentación.

---

## Licencia y Marca

Este proyecto es software libre distribuido bajo la licencia **MIT**. Consulta el archivo [`LICENSE`](./LICENSE) para más detalles.

> **Aviso de Marca:** El nombre **KitchCalc**, su logotipo, imagen de marca y nombres de dominio asociados son propiedad exclusiva del autor y no forman parte de los derechos otorgados por la licencia de software.
