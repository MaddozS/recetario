import type { SyncPlanInput } from '@recetario/types';
import { FEATURE_FLAGS, TIER_CONFIG } from './plans-config';

type EnvRecord = Record<string, unknown>;

function readEnvFlag(key: string, env?: EnvRecord): string | undefined {
  const fromBinding = env?.[key];
  if (typeof fromBinding === 'string' && fromBinding.length > 0) {
    return fromBinding;
  }
  return process.env[key];
}

/**
 * Indica si Stripe debe omitirse por configuración explícita de modo offline.
 * No asume offline por ausencia de `STRIPE_SECRET_KEY` para mantener intactos
 * los tests unitarios que mockean Stripe sin variables de entorno.
 */
export function isStripeOffline(env?: EnvRecord): boolean {
  const stripeOffline = readEnvFlag('STRIPE_OFFLINE', env);
  if (stripeOffline === 'true' || stripeOffline === '1') return true;

  const offlineMode = readEnvFlag('OFFLINE_MODE', env);
  return offlineMode === 'true' || offlineMode === '1';
}

export function hasRealStripeSecret(env?: EnvRecord): boolean {
  const secret = readEnvFlag('STRIPE_SECRET_KEY', env)?.trim();
  if (!secret) return false;
  if (secret.includes('tu_stripe_secret_key') || secret === 'sk_test_placeholder') return false;
  return true;
}

export function isStripeNetworkOrConfigError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    type?: unknown;
    code?: unknown;
    name?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  const type = typeof candidate.type === 'string' ? candidate.type : '';
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  const message = typeof candidate.message === 'string' ? candidate.message : '';

  if (type === 'StripeConnectionError' || name === 'StripeConnectionError') {
    return true;
  }
  if (/^(ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH)$/.test(code)) {
    return true;
  }
  if (
    /STRIPE_SECRET_KEY environment variable is not set|fetch failed|network|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|socket hang up|connection/i.test(
      message
    )
  ) {
    return true;
  }
  if (candidate.cause && candidate.cause !== error) {
    return isStripeNetworkOrConfigError(candidate.cause);
  }
  return false;
}

/**
 * Catálogo determinista de planes para entornos locales sin conexión a Stripe.
 * Alineado con `TIER_CONFIG`, `FEATURE_FLAGS` y precios MXN del producto.
 */
export function getOfflinePlans(
  env: Record<string, string | undefined> = process.env
): SyncPlanInput[] {
  const basicLimits = TIER_CONFIG.basic.limits;
  const proLimits = TIER_CONFIG.pro.limits;

  return [
    {
      id: 'basic_monthly',
      stripePriceId: env.STRIPE_PRICE_ID_BASIC_MONTHLY?.trim() || 'price_basic_monthly_local',
      name: 'KitchCalc Basic',
      tier: 'basic',
      billingInterval: 'monthly',
      priceCents: 7900,
      currency: 'mxn',
      recipesLimit: basicLimits.recipes,
      ingredientsLimit: basicLimits.ingredients,
      featuresJson: JSON.stringify(FEATURE_FLAGS.basic),
      active: true,
    },
    {
      id: 'basic_yearly',
      stripePriceId: env.STRIPE_PRICE_ID_BASIC_YEARLY?.trim() || 'price_basic_yearly_local',
      name: 'KitchCalc Basic',
      tier: 'basic',
      billingInterval: 'yearly',
      priceCents: 75800,
      currency: 'mxn',
      recipesLimit: basicLimits.recipes,
      ingredientsLimit: basicLimits.ingredients,
      featuresJson: JSON.stringify(FEATURE_FLAGS.basic),
      active: true,
    },
    {
      id: 'pro_monthly',
      stripePriceId: env.STRIPE_PRICE_ID_PRO_MONTHLY?.trim() || 'price_pro_monthly_local',
      name: 'KitchCalc Pro',
      tier: 'pro',
      billingInterval: 'monthly',
      priceCents: 24900,
      currency: 'mxn',
      recipesLimit: proLimits.recipes,
      ingredientsLimit: proLimits.ingredients,
      featuresJson: JSON.stringify(FEATURE_FLAGS.pro),
      active: true,
    },
    {
      id: 'pro_yearly',
      stripePriceId: env.STRIPE_PRICE_ID_PRO_YEARLY?.trim() || 'price_pro_yearly_local',
      name: 'KitchCalc Pro',
      tier: 'pro',
      billingInterval: 'yearly',
      priceCents: 239000,
      currency: 'mxn',
      recipesLimit: proLimits.recipes,
      ingredientsLimit: proLimits.ingredients,
      featuresJson: JSON.stringify(FEATURE_FLAGS.pro),
      active: true,
    },
  ];
}
