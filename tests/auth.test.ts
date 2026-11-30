import { describe, it, expect, beforeAll } from 'vitest';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import { randomBytes } from 'node:crypto';
import { registerAuth } from '../apps/api/src/auth';
import { totp, sealSecret, openSecret } from '../apps/api/src/totp';

// Minimal in-memory stand-in for the Prisma calls auth.ts makes (no DB needed).
function fakeDb() {
  const t = { user: [] as any[], refreshToken: [] as any[] };
  const match = (r: any, w: any) => Object.entries(w).every(([k, v]) => (v === null ? r[k] == null : r[k] === v));
  const model = (rows: any[]) => ({
    findUnique: async ({ where }: any) => rows.find(r => match(r, where)) ?? null,
    create: async ({ data }: any) => { const r = { id: crypto.randomUUID(), usedAt: null, revokedAt: null, mfaEnabled: false, totpSecretEnc: null, ...data }; rows.push(r); return r; },
    update: async ({ where, data }: any) => Object.assign(rows.find(r => match(r, where)), data),
    updateMany: async ({ where, data }: any) => { const m = rows.filter(r => match(r, where)); m.forEach(r => Object.assign(r, data)); return { count: m.length }; },
  });
  return { user: model(t.user), refreshToken: model(t.refreshToken) } as any;
}
const cookies = (res: any) => Object.fromEntries(res.cookies.map((c: any) => [c.name, c.value]));
const authKey = randomBytes(32).toString('base64');
const envelope = { salt: 'c2FsdA==', wrappedMek: 'd3JhcA==', wrappedMekRecovery: 'cmVj', kdfIterations: 600000 };
const body = { email: 'Me@Example.com', authKey, envelope };

let app: ReturnType<typeof Fastify>;
beforeAll(async () => {
  process.env.PEPPER = 'pepper'; process.env.TOTP_KEY = randomBytes(32).toString('base64');
  app = Fastify();
  await app.register(cookie);
  await app.register(jwt, { secret: 'x'.repeat(32), cookie: { cookieName: 'at', signed: false } });
  await registerAuth(app, fakeDb());
});

describe('totp', () => {
  it('matches RFC 6238 vector', () => expect(totp(Buffer.from('12345678901234567890'), 59_000, 8)).toBe('94287082'));
  it('seals and opens the secret', () => { const s = randomBytes(20); expect(openSecret(sealSecret(s))).toEqual(s); });
});

describe('auth flow', () => {
  it('registers, rejects bad credentials identically, and logs in', async () => {
    expect((await app.inject({ method: 'POST', url: '/auth/register', payload: body })).statusCode).toBe(201);
    expect((await app.inject({ method: 'POST', url: '/auth/register', payload: body })).statusCode).toBe(409);
    const bad = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'me@example.com', authKey: randomBytes(32).toString('base64') } });
    const none = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'nobody@example.com', authKey } });
    expect([bad.statusCode, none.statusCode, bad.body]).toEqual([401, 401, none.body]);
    const ok = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'ME@example.com', authKey } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().envelope.salt).toBe(envelope.salt);
    expect(ok.cookies.every((c: any) => c.httpOnly && c.sameSite === 'Strict')).toBe(true);
  });
  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const login = cookies(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'me@example.com', authKey } }));
    const r1 = await app.inject({ method: 'POST', url: '/auth/refresh', cookies: { rt: login.rt } });
    expect(r1.statusCode).toBe(204);
    const next = cookies(r1).rt; expect(next).not.toBe(login.rt);
    expect((await app.inject({ method: 'POST', url: '/auth/refresh', cookies: { rt: login.rt } })).statusCode).toBe(401); // replay
    expect((await app.inject({ method: 'POST', url: '/auth/refresh', cookies: { rt: next } })).statusCode).toBe(401);     // family dead
  });
  it('enforces TOTP once enabled', async () => {
    const at = cookies(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'me@example.com', authKey } })).at;
    const setup = await app.inject({ method: 'POST', url: '/auth/totp/setup', cookies: { at } });
    expect(setup.statusCode).toBe(200);
    const code = () => totp(Buffer.from(Buffer.from(base32(setup.json().secret))), Date.now());
    expect((await app.inject({ method: 'POST', url: '/auth/totp/enable', cookies: { at }, payload: { code: '000000' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/auth/totp/enable', cookies: { at }, payload: { code: code() } })).statusCode).toBe(204);
    const login = (totpCode?: string) => app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'me@example.com', authKey, totp: totpCode } });
    expect((await login()).json().error).toBe('mfa_required');
    expect((await login('000000')).statusCode).toBe(401);
    expect((await login(code())).statusCode).toBe(200);
  });
  it('rejects unauthenticated TOTP setup', async () => expect((await app.inject({ method: 'POST', url: '/auth/totp/setup' })).statusCode).toBe(401));
});

function base32(s: string) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of s) bits += A.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)));
}
