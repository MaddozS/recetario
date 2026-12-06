/**
 * Seed 100% offline para desarrollo y revisión local con PostgreSQL.
 *
 * - Puebla `subscription_plans` sin llamar a Stripe (`getOfflinePlans`).
 * - Crea 3 cuentas de prueba verificadas con contraseña (`Test1234!`) en planes
 *   Pro, Basic y Free, listas para iniciar sesión sin Google OAuth ni Resend.
 * - Carga recetas e ingredientes de ejemplo desde `data/*.example.json` (sin
 *   depender de archivos locales en `.gitignore`).
 *
 * Idempotente por defecto: si un usuario ya tiene recetas o ingredientes, los
 * conserva. Usa `--reset` para regenerar los datos de las cuentas de prueba.
 */
import dotenv from 'dotenv';
import { randomBytes, scrypt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// El `.env` raíz tiene prioridad para evitar desincronización con `packages/db/.env`.
dotenv.config({ path: resolve(__dirname, '../../../.env') });
dotenv.config();

import { PrismaClient } from './generated-node/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getOfflinePlans } from '../../stripe/src/offline';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

const resetData = process.argv.includes('--reset');

const SCRYPT_CONFIG = {
  N: 16384,
  r: 16,
  p: 1,
  dkLen: 64,
  maxmem: 128 * 16384 * 16 * 2,
};

function hashPasswordForBetterAuth(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return new Promise((resolveHash, rejectHash) => {
    scrypt(
      password.normalize('NFKC'),
      salt,
      SCRYPT_CONFIG.dkLen,
      {
        N: SCRYPT_CONFIG.N,
        r: SCRYPT_CONFIG.r,
        p: SCRYPT_CONFIG.p,
        maxmem: SCRYPT_CONFIG.maxmem,
      },
      (err, derivedKey) => {
        if (err) rejectHash(err);
        else resolveHash(`${salt}:${derivedKey.toString('hex')}`);
      }
    );
  });
}

interface IngredientSeed {
  id: number;
  name: string;
  unit: string;
  price: number;
  purchaseQuantity: number;
  brand?: string | null;
  supplier?: string | null;
}

interface RecipeSeed {
  id: number;
  name: string;
  category?: string | null;
  instructions?: string | null;
  desiredMargin: number;
  fixedCostsPercentage: number;
  ingredients: {
    ingredientId: number;
    quantity: number;
    unit: string;
    comment?: string | null;
  }[];
  presentations: {
    id?: number;
    name: string;
    unitsPerBatch: number;
    salePrice?: number | null;
  }[];
  fixedCosts?: {
    id?: number;
    name: string;
    type: 'PERCENTAGE' | 'AMOUNT';
    base: 'PER_BATCH' | 'PER_UNIT' | 'PER_HOUR';
    value: number;
    hours?: number | null;
  }[];
}

interface TestUserSpec {
  id: string;
  accountId: string;
  subscriptionId: string | null;
  planId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  theme: 'system' | 'light' | 'dark';
  accentColor: 'indigo' | 'violet' | 'blue' | 'emerald' | 'rose' | 'amber' | 'coral';
  recipeCount: number | 'all';
}

const DEFAULT_PASSWORD = process.env.TEST_USERS_PASSWORD?.trim() || 'Test1234!';

const TEST_USERS: TestUserSpec[] = [
  {
    id: 'test-user-pro',
    accountId: 'test-account-pro',
    subscriptionId: 'test-sub-pro',
    planId: 'pro_monthly',
    email: 'pro@kitchcalc.local',
    firstName: 'Demo',
    lastName: 'Pro',
    theme: 'system',
    accentColor: 'emerald',
    recipeCount: 'all',
  },
  {
    id: 'test-user-basic',
    accountId: 'test-account-basic',
    subscriptionId: 'test-sub-basic',
    planId: 'basic_monthly',
    email: 'basic@kitchcalc.local',
    firstName: 'Demo',
    lastName: 'Basic',
    theme: 'light',
    accentColor: 'indigo',
    recipeCount: 5,
  },
  {
    id: 'test-user-free',
    accountId: 'test-account-free',
    subscriptionId: null,
    planId: null,
    email: 'free@kitchcalc.local',
    firstName: 'Demo',
    lastName: 'Free',
    theme: 'light',
    accentColor: 'coral',
    recipeCount: 3,
  },
];

function loadExampleData(): { ingredients: IngredientSeed[]; recipes: RecipeSeed[] } {
  const dataDir = resolve(__dirname, '../../../data');
  const ingredientsPath = existsSync(resolve(dataDir, 'ingredients.example.json'))
    ? resolve(dataDir, 'ingredients.example.json')
    : resolve(dataDir, 'ingredients.json');
  const recipesPath = existsSync(resolve(dataDir, 'recipes.example.json'))
    ? resolve(dataDir, 'recipes.example.json')
    : resolve(dataDir, 'recipes.json');

  const ingredients: IngredientSeed[] = existsSync(ingredientsPath)
    ? JSON.parse(readFileSync(ingredientsPath, 'utf-8'))
    : [];
  const recipes: RecipeSeed[] = existsSync(recipesPath)
    ? JSON.parse(readFileSync(recipesPath, 'utf-8'))
    : [];

  return { ingredients, recipes };
}

async function seedDatasetForUser(
  prisma: PrismaClient,
  ownerId: string,
  allIngredients: IngredientSeed[],
  allRecipes: RecipeSeed[],
  recipeCount: number | 'all'
): Promise<{ ingredients: number; recipes: number; skipped: boolean }> {
  const [existingRecipes, existingIngredients] = await Promise.all([
    prisma.recipe.count({ where: { ownerId } }),
    prisma.ingredient.count({ where: { ownerId } }),
  ]);

  if (!resetData && (existingRecipes > 0 || existingIngredients > 0)) {
    return {
      ingredients: existingIngredients,
      recipes: existingRecipes,
      skipped: true,
    };
  }

  if (resetData) {
    await prisma.recipe.deleteMany({ where: { ownerId } });
    await prisma.ingredient.deleteMany({ where: { ownerId } });
  }

  const selectedRecipes =
    recipeCount === 'all' ? allRecipes : allRecipes.slice(0, Math.max(0, recipeCount));

  const neededIngredientIds = new Set<number>();
  if (recipeCount === 'all') {
    for (const ing of allIngredients) neededIngredientIds.add(ing.id);
  } else {
    for (const rec of selectedRecipes) {
      for (const item of rec.ingredients) neededIngredientIds.add(item.ingredientId);
    }
  }

  const selectedIngredients = allIngredients.filter((ing) => neededIngredientIds.has(ing.id));
  const ingredientIdMap = new Map<number, number>();

  for (const ing of selectedIngredients) {
    const created = await prisma.ingredient.create({
      data: {
        ownerId,
        name: ing.name,
        unit: ing.unit,
        price: ing.price,
        purchaseQuantity: ing.purchaseQuantity,
        brand: ing.brand?.trim() || null,
        supplier: ing.supplier?.trim() || null,
      },
      select: { id: true },
    });
    ingredientIdMap.set(ing.id, created.id);
  }

  for (const rec of selectedRecipes) {
    const mappedIngredients = rec.ingredients
      .map((item) => {
        const mappedId = ingredientIdMap.get(item.ingredientId);
        if (!mappedId) return null;
        return {
          ingredientId: mappedId,
          quantity: item.quantity,
          unit: item.unit,
          comment: item.comment?.trim() || null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    await prisma.recipe.create({
      data: {
        ownerId,
        name: rec.name,
        category: rec.category?.trim() || null,
        instructions: rec.instructions?.trim() || null,
        desiredMargin: rec.desiredMargin,
        fixedCostsPercentage: rec.fixedCostsPercentage,
        updatedAt: new Date(),
        recipeIngredients: {
          create: mappedIngredients,
        },
        presentations: {
          create: rec.presentations.map((p) => ({
            name: p.name,
            unitsPerBatch: p.unitsPerBatch,
            salePrice: p.salePrice ?? null,
          })),
        },
        ...(rec.fixedCosts && rec.fixedCosts.length > 0
          ? {
              recipeFixedCosts: {
                create: rec.fixedCosts.map((fc) => ({
                  name: fc.name,
                  type: fc.type,
                  base: fc.base,
                  value: fc.value,
                  hours: fc.hours ?? null,
                })),
              },
            }
          : {}),
      },
    });
  }

  return {
    ingredients: selectedIngredients.length,
    recipes: selectedRecipes.length,
    skipped: false,
  };
}

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    // 1. Seed offline subscription plans (zero Stripe calls)
    const plans = getOfflinePlans(process.env);
    for (const plan of plans) {
      await prisma.subscriptionPlan.upsert({
        where: { id: plan.id },
        update: plan,
        create: plan,
      });
    }
    console.log(
      `✔ Planes offline sincronizados (${plans.length}): ${plans.map((p) => p.id).join(', ')}`
    );

    // 2. Seed testing users with verified email + scrypt password + plan + sample data
    const { ingredients, recipes } = loadExampleData();
    const now = new Date();
    const oneYearFromNow = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    for (const spec of TEST_USERS) {
      const passwordHash = await hashPasswordForBetterAuth(DEFAULT_PASSWORD);
      const fullName = `${spec.firstName} ${spec.lastName}`;

      const existingByEmail = await prisma.user.findUnique({ where: { email: spec.email } });
      const userId = existingByEmail?.id ?? spec.id;

      await prisma.user.upsert({
        where: { id: userId },
        update: {
          name: fullName,
          firstName: spec.firstName,
          lastName: spec.lastName,
          email: spec.email,
          emailVerified: true,
        },
        create: {
          id: userId,
          name: fullName,
          firstName: spec.firstName,
          lastName: spec.lastName,
          email: spec.email,
          emailVerified: true,
          role: 'USER',
        },
      });

      const existingCredAccount = await prisma.account.findFirst({
        where: { userId, providerId: 'credential' },
        select: { id: true },
      });

      if (existingCredAccount) {
        await prisma.account.update({
          where: { id: existingCredAccount.id },
          data: { password: passwordHash, accountId: userId },
        });
      } else {
        await prisma.account.create({
          data: {
            id: spec.accountId,
            accountId: userId,
            providerId: 'credential',
            userId,
            password: passwordHash,
          },
        });
      }

      await prisma.userPreferences.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          theme: spec.theme,
          accentColor: spec.accentColor,
          updatedAt: now,
        },
      });

      if (spec.planId && spec.subscriptionId) {
        await prisma.subscription.upsert({
          where: { id: spec.subscriptionId },
          update: {
            userId,
            planId: spec.planId,
            status: 'active',
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            currentPeriodStart: now,
            currentPeriodEnd: oneYearFromNow,
            cancelAtPeriodEnd: false,
            trialEnd: null,
          },
          create: {
            id: spec.subscriptionId,
            userId,
            planId: spec.planId,
            status: 'active',
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            currentPeriodStart: now,
            currentPeriodEnd: oneYearFromNow,
            cancelAtPeriodEnd: false,
            trialEnd: null,
          },
        });
      } else {
        await prisma.subscription.deleteMany({ where: { userId } });
      }

      const seeded = await seedDatasetForUser(
        prisma,
        userId,
        ingredients,
        recipes,
        spec.recipeCount
      );
      const statusLabel = seeded.skipped ? 'datos conservados' : 'datos cargados';
      console.log(
        `✔ ${spec.email} (${spec.planId ?? 'free'}) — ${seeded.recipes} recetas, ${seeded.ingredients} ingredientes (${statusLabel})`
      );
    }

    console.log('\nCuentas de prueba listas (contraseña: ' + DEFAULT_PASSWORD + '):');
    console.log(
      '  • Pro   : pro@kitchcalc.local   (todas las funciones + 10 recetas / 38 ingredientes)'
    );
    console.log('  • Basic : basic@kitchcalc.local (duplicar + planificador hasta 3 recetas)');
    console.log('  • Free  : free@kitchcalc.local  (límites Free + prompts de upgrade)');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Offline seed error:', err);
  process.exit(1);
});
