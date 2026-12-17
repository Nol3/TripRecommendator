import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRateLimit } = require('../services/rateLimit.js');

interface CallResult { status: number; body: { error?: string; code?: string } | null; headers: Record<string, string>; nextCalled: boolean }

function call(mw: (req: unknown, res: unknown, next: () => void) => unknown, ip: string): CallResult {
  let status = 0;
  let body: { error?: string; code?: string } | null = null;
  let nextCalled = false;
  const headers: Record<string, string> = {};
  const req = { ip };
  const res = {
    setHeader(key: string, value: string) { headers[key] = value; },
    status(code: number) { status = code; return res; },
    json(payload: { error?: string; code?: string }) { body = payload; return res; },
  };
  mw(req, res, () => { nextCalled = true; });
  return { status, body, headers, nextCalled };
}

describe('rate limit en memoria', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deja pasar hasta el máximo y corta con 429 + Retry-After', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    const mw = createRateLimit({ windowMs: 60000, max: 2 });

    expect(call(mw, '1.2.3.4').nextCalled).toBe(true);
    expect(call(mw, '1.2.3.4').nextCalled).toBe(true);

    const blocked = call(mw, '1.2.3.4');
    expect(blocked.nextCalled).toBe(false);
    expect(blocked.status).toBe(429);
    expect(blocked.body?.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['Retry-After'])).toBeGreaterThanOrEqual(1);

    // Otra IP no queda bloqueada por el contador de la primera
    expect(call(mw, '5.6.7.8').nextCalled).toBe(true);
  });

  it('reinicia la ventana pasada la duración', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    const mw = createRateLimit({ windowMs: 1000, max: 1 });

    expect(call(mw, '1.2.3.4').nextCalled).toBe(true);
    expect(call(mw, '1.2.3.4').status).toBe(429);

    vi.setSystemTime(new Date('2026-01-01T10:00:02Z'));
    expect(call(mw, '1.2.3.4').nextCalled).toBe(true);
  });
});
