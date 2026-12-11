import dotenv from 'dotenv';
import pg from 'pg';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// El `.env` raíz tiene prioridad para evitar desincronización con `packages/db/.env`.
dotenv.config({ path: resolve(__dirname, '../../../.env') });
dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

interface IngredientInput {
  id: number;
  name: string;
  unit: string;
  price: number;
  purchaseQuantity: number;
  brand?: string | null;
  supplier?: string | null;
}

interface RecipeInput {
  id: number;
  name: string;
  category?: string;
  instructions?: string;
  desiredMargin: number;
  fixedCostsPercentage: number;
  ingredients: {
    ingredientId: number;
    quantity: number;
    unit: string;
    comment?: string;
  }[];
  presentations: {
    id: number;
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

async function seed() {
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();

  try {
    const dataDir = resolve(__dirname, '../../../data');
    const ingredientsPath = existsSync(resolve(dataDir, 'ingredients.json'))
      ? resolve(dataDir, 'ingredients.json')
      : resolve(dataDir, 'ingredients.example.json');
    const recipesPath = existsSync(resolve(dataDir, 'recipes.json'))
      ? resolve(dataDir, 'recipes.json')
      : resolve(dataDir, 'recipes.example.json');

    // 1. Resolve ownerId from environment variables (or local default)
    let ownerId = process.env.RECIPES_STATIC_OWNER_ID?.trim() || '';
    const ownerEmail = process.env.RECIPES_STATIC_OWNER_EMAIL?.trim();
    if (!ownerId && ownerEmail) {
      const existingUserRes = await client.query(`SELECT id FROM "user" WHERE email = $1`, [
        ownerEmail,
      ]);
      if (existingUserRes.rows.length > 0) {
        ownerId = existingUserRes.rows[0].id;
        console.log(`Using existing target user ID for ${ownerEmail}: ${ownerId}`);
      }
    }
    if (!ownerId) {
      ownerId = 'recetario-local-owner-id';
    }

    // 2. Seed Ingredients
    let ingredientCount = 0;
    if (existsSync(ingredientsPath)) {
      const ingredients: IngredientInput[] = JSON.parse(readFileSync(ingredientsPath, 'utf-8'));
      for (const ing of ingredients) {
        await client.query(
          `INSERT INTO ingredients (id, owner_id, name, unit, price, purchase_quantity, brand, supplier)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             owner_id = EXCLUDED.owner_id,
             name = EXCLUDED.name,
             unit = EXCLUDED.unit,
             price = EXCLUDED.price,
             purchase_quantity = EXCLUDED.purchase_quantity,
             brand = EXCLUDED.brand,
             supplier = EXCLUDED.supplier`,
          [
            ing.id,
            ownerId,
            ing.name,
            ing.unit,
            ing.price,
            ing.purchaseQuantity,
            ing.brand || null,
            ing.supplier || null,
          ]
        );
        ingredientCount++;
      }
      console.log(`Seeded ${ingredientCount} ingredients for owner ${ownerId}`);

      const maxIngRes = await client.query(`SELECT MAX(id) as max_id FROM ingredients`);
      const maxIngId = maxIngRes.rows[0]?.max_id;
      if (maxIngId) {
        await client.query(`SELECT setval('ingredients_id_seq', $1, true)`, [maxIngId]);
      }
    } else {
      console.log('No ingredients file found; skipping ingredients seeding.');
    }

    // 3. Seed Recipes
    let recipeCount = 0;
    if (existsSync(recipesPath)) {
      const recipes: RecipeInput[] = JSON.parse(readFileSync(recipesPath, 'utf-8'));
      for (const rec of recipes) {
        await client.query(
          `INSERT INTO recipes (id, owner_id, name, category, instructions, desired_margin, fixed_costs_percentage, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (id) DO UPDATE SET
           owner_id = EXCLUDED.owner_id,
           name = EXCLUDED.name,
           category = EXCLUDED.category,
           instructions = EXCLUDED.instructions,
           desired_margin = EXCLUDED.desired_margin,
           fixed_costs_percentage = EXCLUDED.fixed_costs_percentage,
           updated_at = NOW()`,
          [
            rec.id,
            ownerId,
            rec.name,
            rec.category ?? null,
            rec.instructions ?? null,
            rec.desiredMargin,
            rec.fixedCostsPercentage,
          ]
        );

        await client.query(`DELETE FROM recipe_ingredients WHERE recipe_id = $1`, [rec.id]);
        const mergedIngredients = new Map<
          number,
          {
            ingredientId: number;
            quantity: number;
            unit: string;
            comment: string | null;
          }
        >();
        for (const ri of rec.ingredients) {
          const existing = mergedIngredients.get(ri.ingredientId);
          if (existing) {
            existing.quantity += ri.quantity;
            if (ri.comment && !existing.comment) existing.comment = ri.comment;
            else if (ri.comment && existing.comment) existing.comment += '; ' + ri.comment;
          } else {
            mergedIngredients.set(ri.ingredientId, {
              ingredientId: ri.ingredientId,
              quantity: ri.quantity,
              unit: ri.unit,
              comment: ri.comment ?? null,
            });
          }
        }

        for (const mi of mergedIngredients.values()) {
          await client.query(
            `INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit, comment)
           VALUES ($1, $2, $3, $4, $5)`,
            [rec.id, mi.ingredientId, mi.quantity, mi.unit, mi.comment]
          );
        }

        for (const p of rec.presentations) {
          await client.query(
            `INSERT INTO recipe_presentations (id, recipe_id, name, units_per_batch, sale_price)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET
             recipe_id = EXCLUDED.recipe_id,
             name = EXCLUDED.name,
             units_per_batch = EXCLUDED.units_per_batch,
             sale_price = EXCLUDED.sale_price`,
            [p.id, rec.id, p.name, p.unitsPerBatch, p.salePrice ?? null]
          );
        }

        if (rec.fixedCosts && rec.fixedCosts.length > 0) {
          await client.query(`DELETE FROM recipe_fixed_costs WHERE recipe_id = $1`, [rec.id]);
          for (const fc of rec.fixedCosts) {
            if (fc.id) {
              await client.query(
                `INSERT INTO recipe_fixed_costs (id, recipe_id, name, type, base, value, hours)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               ON CONFLICT (id) DO UPDATE SET
                 recipe_id = EXCLUDED.recipe_id,
                 name = EXCLUDED.name,
                 type = EXCLUDED.type,
                 base = EXCLUDED.base,
                 value = EXCLUDED.value,
                 hours = EXCLUDED.hours`,
                [fc.id, rec.id, fc.name, fc.type, fc.base, fc.value, fc.hours ?? null]
              );
            } else {
              await client.query(
                `INSERT INTO recipe_fixed_costs (recipe_id, name, type, base, value, hours)
               VALUES ($1, $2, $3, $4, $5, $6)`,
                [rec.id, fc.name, fc.type, fc.base, fc.value, fc.hours ?? null]
              );
            }
          }
        }

        recipeCount++;
        console.log(`  ${rec.name}`);
      }
      console.log(`Seeded ${recipeCount} recipes for owner ${ownerId}`);

      // 4. Reset sequences
      const maxRecRes = await client.query(`SELECT MAX(id) as max_id FROM recipes`);
      if (maxRecRes.rows[0]?.max_id) {
        await client.query(`SELECT setval('recipes_id_seq', $1, true)`, [maxRecRes.rows[0].max_id]);
      }

      const maxRiRes = await client.query(`SELECT MAX(id) as max_id FROM recipe_ingredients`);
      if (maxRiRes.rows[0]?.max_id) {
        await client.query(`SELECT setval('recipe_ingredients_id_seq', $1, true)`, [
          maxRiRes.rows[0].max_id,
        ]);
      }

      const maxPresRes = await client.query(`SELECT MAX(id) as max_id FROM recipe_presentations`);
      if (maxPresRes.rows[0]?.max_id) {
        await client.query(`SELECT setval('recipe_presentations_id_seq', $1, true)`, [
          maxPresRes.rows[0].max_id,
        ]);
      }

      const maxRfcRes = await client.query(`SELECT MAX(id) as max_id FROM recipe_fixed_costs`);
      if (maxRfcRes.rows[0]?.max_id) {
        await client.query(`SELECT setval('recipe_fixed_costs_id_seq', $1, true)`, [
          maxRfcRes.rows[0].max_id,
        ]);
      }
    } else {
      console.log('No recipes file found; skipping recipes seeding.');
    }
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((e) => {
  console.error('Seed error:', e);
  process.exit(1);
});
