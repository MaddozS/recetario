import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { envelope } from '../envelope';
import { errorHandler } from '../error-handler';
import { hostAllowlist } from '../host-allowlist';
import type { AuthVariables } from '../middleware/auth';

const { mockGetStripeCustomerId, mockCreatePortalSession } = vi.hoisted(() => ({
  mockGetStripeCustomerId: vi.fn(),
  mockCreatePortalSession: vi.fn(),
}));

vi.mock('@recetario/db', () => ({
  getStripeCustomerId: mockGetStripeCustomerId,
}));

vi.mock('@recetario/stripe/server', async () => {
  const { isStripeOffline, isStripeNetworkOrConfigError } =
    await import('../../../../packages/stripe/src/offline');
  return {
    createPortalSession: mockCreatePortalSession,
    isStripeOffline,
    isStripeNetworkOrConfigError,
  };
});

const { stripePortalHandler } = await import('./portal');

const mockUser = {
  id: 'user_123',
  email: 'test@recetario.io',
};

function buildApp() {
  const app = new Hono<{ Variables: AuthVariables }>();
  app.onError(errorHandler());
  app.use('*', envelope());
  app.use('*', hostAllowlist());
  app.use('*', async (c, next) => {
    c.set('user', mockUser as any);
    c.set('session', { id: 'sess_1' } as any);
    await next();
  });
  app.post('/api/stripe/portal', stripePortalHandler());
  return app;
}

describe('stripePortalHandler', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns 404 if no customer ID is associated with the user', async () => {
    mockGetStripeCustomerId.mockResolvedValueOnce(null);
    const res = await buildApp().request('/api/stripe/portal', { method: 'POST' }, {});
    expect(res.status).toBe(404);
    const data = (await res.json()) as any;
    expect(data.error.code).toBe('NOT_FOUND');
  });

  it('returns portal URL when customer exists', async () => {
    mockGetStripeCustomerId.mockResolvedValueOnce('cus_test789');
    mockCreatePortalSession.mockResolvedValueOnce({
      url: 'https://billing.stripe.com/p/session/test',
    });

    const res = await buildApp().request('/api/stripe/portal', { method: 'POST' }, {});

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: 'https://billing.stripe.com/p/session/test',
    });
    expect(mockCreatePortalSession).toHaveBeenCalledWith(
      'cus_test789',
      'http://localhost/settings?tab=billing'
    );
  });

  it('returns 409 with a clear message when STRIPE_OFFLINE is enabled', async () => {
    const res = await buildApp().request(
      '/api/stripe/portal',
      { method: 'POST' },
      { STRIPE_OFFLINE: 'true' }
    );

    expect(res.status).toBe(409);
    const data = (await res.json()) as { error: { code: string; message: string } };
    expect(data.error.code).toBe('DOMAIN_ERROR');
    expect(data.error.message).toMatch(/sin conexión/i);
    expect(mockGetStripeCustomerId).not.toHaveBeenCalled();
    expect(mockCreatePortalSession).not.toHaveBeenCalled();
  });
});
