import type { Handler } from 'hono';
import { getStripeCustomerId } from '@recetario/db';
import {
  createPortalSession,
  isStripeNetworkOrConfigError,
  isStripeOffline,
} from '@recetario/stripe/server';
import type { AuthVariables } from '../middleware/auth';
import { ApiError } from '../errors';
import { getAppOrigin } from '../url-utils';

export function stripePortalHandler(): Handler<{ Variables: AuthVariables }> {
  return async (c) => {
    if (isStripeOffline(c.env as Record<string, unknown>)) {
      throw new ApiError(
        'DOMAIN_ERROR',
        'El portal de facturación de Stripe no está disponible sin conexión.'
      );
    }

    const user = c.get('user');

    const customerId = await getStripeCustomerId(user.id);
    if (!customerId) throw new ApiError('NOT_FOUND', 'No subscription found');
    const appOrigin = getAppOrigin(c);
    try {
      const portalSession = await createPortalSession(
        customerId,
        `${appOrigin}/settings?tab=billing`
      );
      return c.json({ url: portalSession.url });
    } catch (err) {
      if (isStripeNetworkOrConfigError(err)) {
        throw new ApiError(
          'DOMAIN_ERROR',
          'No se pudo conectar con Stripe. El portal de facturación no está disponible sin conexión.'
        );
      }
      throw err;
    }
  };
}
