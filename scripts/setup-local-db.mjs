import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const envPath = resolve(root, '.env');
const dbPkgDir = resolve(root, 'packages/db');

function parseEnvFile(filePath) {
  const vars = {};
  if (!existsSync(filePath)) return vars;
  for (const rawLine of readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

const fileEnv = parseEnvFile(envPath);
const databaseUrl = process.env.DATABASE_URL || fileEnv.DATABASE_URL;

if (!databaseUrl) {
  console.error('[setup-local-db] DATABASE_URL no está definido en .env.');
  console.error('  Copia .env.example a .env y apunta DATABASE_URL a tu PostgreSQL local.');
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(databaseUrl);
} catch {
  console.error('[setup-local-db] DATABASE_URL no es una URL válida.');
  process.exit(1);
}

const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
if (!localHosts.has(parsedUrl.hostname)) {
  console.error(
    `[setup-local-db] Abortando por seguridad: DATABASE_URL apunta a "${parsedUrl.hostname}", no a PostgreSQL local.`
  );
  console.error('  Cambia DATABASE_URL en .env a localhost antes de ejecutar db:setup:local.');
  process.exit(1);
}

const dbName = parsedUrl.pathname.replace(/^\//, '');
if (!dbName || !/^[a-zA-Z0-9_-]+$/.test(dbName)) {
  console.error(`[setup-local-db] Nombre de base de datos inválido: "${dbName}"`);
  process.exit(1);
}

// 1. Crear la base de datos local si todavía no existe (usando `pg` de packages/db)
const dbRequire = createRequire(resolve(dbPkgDir, 'package.json'));
const pg = dbRequire('pg');

const adminUrl = new URL(parsedUrl.toString());
adminUrl.pathname = '/postgres';
adminUrl.searchParams.delete('schema');

const client = new pg.Client({ connectionString: adminUrl.toString() });
try {
  await client.connect();
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) {
    await client.query(`CREATE DATABASE "${dbName}"`);
    console.log(`[setup-local-db] Base de datos "${dbName}" creada en PostgreSQL local.`);
  } else {
    console.log(`[setup-local-db] Base de datos "${dbName}" ya existe en PostgreSQL local.`);
  }
} catch (err) {
  console.error(
    '[setup-local-db] No se pudo conectar a PostgreSQL local en ' +
      `${parsedUrl.hostname}:${parsedUrl.port || 5432}.`
  );
  console.error(
    '  Verifica que el servicio de PostgreSQL esté encendido (ej. brew services start postgresql@17).'
  );
  console.error('  Detalle:', err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}

function run(bin, args, cwd, extraEnv = {}) {
  const result = spawnSync(bin, args, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...fileEnv,
      CHECKPOINT_DISABLE: '1',
      ...extraEnv,
    },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const prismaBin = resolve(dbPkgDir, 'node_modules/.bin/prisma');
const tsxBin = resolve(dbPkgDir, 'node_modules/.bin/tsx');
const resetFlag = process.argv.includes('--reset') ? ['--reset'] : [];

// 2. Aplicar migraciones de Prisma
console.log('\n[setup-local-db] Aplicando migraciones...');
run(prismaBin, ['migrate', 'deploy'], dbPkgDir);

// 3. Ejecutar seed offline (planes + cuentas de prueba + recetas/ingredientes)
console.log('\n[setup-local-db] Poblando planes y cuentas de prueba offline...');
run(tsxBin, ['prisma/seed-offline.ts', ...resetFlag], dbPkgDir);

// 4. Sincronizar .dev.vars para apps/web y apps/api
console.log('\n[setup-local-db] Sincronizando .dev.vars...');
run(process.execPath, [resolve(root, 'scripts/sync-cloudflare-dev-vars.mjs')], root);

console.log('\n[setup-local-db] Todo listo. Arranca la app con: pnpm dev');
