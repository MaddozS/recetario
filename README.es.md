# KitchCalc (Recetario)

[English](./README.md) | **Español**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node: >=22.21.0](https://img.shields.io/badge/node->=22.21.0-brightgreen.svg)](package.json)
[![pnpm: >=10.34.0](https://img.shields.io/badge/pnpm->=10.34.0-orange.svg)](package.json)

**Calculadora de costeo de recetas, inventario de ingredientes y planificador de producción para negocios gastronómicos.**

---

## ¿Qué es KitchCalc y para qué sirve?

KitchCalc es una aplicación web pensada para emprendedores y profesionales de alimentos —reposteros, panaderos, servicios de catering, food trucks y pequeños productores— que necesitan conocer el **costo real** de cada receta y fijar precios de venta rentables sin depender de hojas de cálculo frágiles ni estimaciones a ojo.

### ¿Qué problema resuelve?

Muchos negocios gastronómicos pequeños calculan sus precios de memoria o en archivos desactualizados, dejando fuera conversiones de unidades, gastos fijos operativos o variaciones por formato de venta. Eso hace fácil cobrar por debajo del costo real y perder dinero en cada pedido.

KitchCalc vuelve cada cálculo transparente y trazable: registras tus ingredientes con su precio y cantidad de compra, armas tus recetas con cantidades exactas y costos fijos, y la aplicación calcula automáticamente costos por unidad, márgenes de utilidad y precios sugeridos para cada presentación de venta.

---

## Funcionalidades principales

- **Inventario de ingredientes**
  - Registro de ingredientes con precio de compra, cantidad comprada, unidades de medida (con conversión automática), marca y proveedor.
  - Cálculo automático del costo por unidad.
  - Protección referencial: impide borrar ingredientes en uso dentro de recetas para no romper costeos existentes.
- **Costeo de recetas y presentaciones**
  - Recetas con ingredientes, categorías, instrucciones, margen objetivo y costos fijos/operativos (porcentaje o monto fijo; por lote, por unidad o por hora de trabajo).
  - Múltiples **presentaciones por lote** (p. ej. pieza individual, caja de 6, pastel entero, mayoreo vs. menudeo) con precio de venta propio y desglose de margen en tiempo real.
  - Duplicado de recetas para crear variantes rápidamente.
- **Planificador de producción**
  - Selecciona varias recetas y las cantidades/lotes a producir para obtener la lista consolidada de insumos necesarios y el costo total de la jornada.
- **Cuentas multi-usuario y suscripciones**
  - Registro e inicio de sesión con correo/contraseña o Google OAuth, verificación de correo, recuperación de contraseña y aislamiento estricto de datos por usuario.
  - Tema claro/oscuro y colores de acento personalizables.
  - Planes por nivel (Free, Basic, Pro) con límites aplicados en servidor e integración con Stripe Checkout y Customer Portal.

---

## Arquitectura y stack tecnológico

Monorepo **pnpm** con dos aplicaciones orientadas a **Cloudflare Workers**:

| App        | Stack                                            | Rol                                                                |
| ---------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `apps/web` | Nuxt 4 + Vue 3 sobre Nitro (`cloudflare_module`) | SSR, routing, SEO, UI y relay same-origin `/api/**`                |
| `apps/api` | Hono + Better Auth + Prisma (PostgreSQL)         | Autoridad: validación, auth, CSRF, límites de plan, Stripe y datos |

```text
apps/
├─ api/                 # Hono Worker (auth, CSRF, límites, Stripe, Prisma)
└─ web/                 # Frontend Nuxt 4 (cliente delgado del API; nunca importa Prisma)
   ├─ app/              # pages, layouts, components/ui, features, composables, utils
   ├─ server/           # Nitro: relay /api/**, bootstrap de sesión, rutas SEO
   ├─ shared/           # utilidades puras compartidas (#shared/*)
   ├─ test/             # Vitest (unit, nuxt) + Playwright (e2e con stub del API)
   └─ wrangler.jsonc    # configuración del Worker por entorno
packages/
├─ auth/                # Better Auth, reglas de contraseña, CSRF y envío de correos
├─ config/              # Configuraciones compartidas de TypeScript, Prettier y env
├─ db/                  # Esquema Prisma, migraciones, CRUD puro multi-tenant y seeds
├─ stripe/              # Helpers de Stripe, catálogo de planes, feature gating y modo offline
└─ types/               # Esquemas Zod y contratos TypeScript compartidos
```

---

## Requisitos

- **Node.js** `>= 22.21.0`
- **pnpm** `>= 10.34.0` (compatible con `10.34` y `11.x`)
- **PostgreSQL** local corriendo en tu máquina (recomendado PostgreSQL 17, p. ej. en macOS: `brew install postgresql@17 && brew services start postgresql@17`)

---

## Setup local (100% offline)

Todo el flujo de desarrollo local funciona **sin conexión a internet** (sin Neon, Stripe, Resend ni Google OAuth).

1. **Clonar e instalar dependencias:**

   ```sh
   git clone https://github.com/MaddozS/recetario.git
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
   - `OFFLINE_MODE="true"` y `STRIPE_OFFLINE="true"` ya vienen activos en `.env.example`.

   > **Nota:** al ejecutar `pnpm dev` o `pnpm db:setup:local`, el `.env` de la raíz se sincroniza automáticamente con `apps/web/.dev.vars` y `apps/api/.dev.vars`.

4. **Crear la base de datos local, aplicar migraciones y sembrar cuentas de prueba:**

   ```sh
   pnpm db:setup:local
   ```

   Este comando valida que `DATABASE_URL` sea local (`localhost`/`127.0.0.1`), crea la base de datos si no existe, aplica migraciones, siembra el catálogo local de planes sin tocar Stripe y crea 3 cuentas de prueba verificadas con recetas e ingredientes de ejemplo:

   | Plan  | Email                   | Contraseña  | Qué incluye                                         |
   | ----- | ----------------------- | ----------- | --------------------------------------------------- |
   | Pro   | `pro@kitchcalc.local`   | `Test1234!` | Todas las funciones + 10 recetas y 38 ingredientes  |
   | Basic | `basic@kitchcalc.local` | `Test1234!` | Duplicar + planificador hasta 3 recetas (5 recetas) |
   | Free  | `free@kitchcalc.local`  | `Test1234!` | Límites Free + prompts de upgrade (3 recetas)       |
   - Para regenerar desde cero los datos de las cuentas de prueba: `pnpm db:setup:local -- --reset`.
   - En modo offline, los botones de checkout y portal de Stripe muestran un aviso controlado y los enlaces de verificación o restablecimiento de contraseña se imprimen en la consola del API (`[EMAIL STUB] Action URL: ...`).

5. **Iniciar los servidores de desarrollo:**

   ```sh
   pnpm dev
   ```

   - Web (Nuxt): `http://localhost:4321`
   - API (Hono / Wrangler): `http://localhost:8787`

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

```sh
# Primera vez: instalar navegadores de Playwright
pnpm --filter @recetario/web exec playwright install chromium firefox webkit

# Suite completa (Chromium + smoke en Firefox y WebKit)
pnpm --filter @recetario/web test:e2e

# Solo Chromium
pnpm --filter @recetario/web exec playwright test --project=chromium
```

### Validaciones de calidad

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
| `pnpm dev`                                               | Web (`:4321`) + API (`:8787`) con Turbo                     |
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

## Contribución

Las contribuciones son bienvenidas. Consulta [`CONTRIBUTING.md`](./CONTRIBUTING.md) para ver el flujo local, convenciones de ramas y guía de Pull Requests.

---

## Licencia y Marca

Este proyecto es software libre distribuido bajo la licencia **MIT**. Consulta el archivo [`LICENSE`](./LICENSE) para más detalles.

> **Aviso de Marca:** El nombre **KitchCalc**, su logotipo, imagen de marca y nombres de dominio asociados son propiedad exclusiva del autor y no forman parte de los derechos otorgados por la licencia de software.
