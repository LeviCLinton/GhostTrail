import type { FastifyInstance, FastifyReply } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { hash, verify, Algorithm } from '@node-rs/argon2';
import { RegisterSchema, LoginSchema, TotpCodeSchema } from '@ghosttrail/shared';
import { newSecret, openSecret, otpauthUri, sealSecret, totpVerify, b32enc } from './totp.js';

const ARGON = { algorithm: Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const REFRESH_DAYS = 14;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
// Emails are never stored: only an HMAC keyed with a server-side pepper, used for login lookup.
const emailHash = (e: string) => createHmac('sha256', process.env.PEPPER!).update(e.trim().toLowerCase()).digest('hex');
let dummy: Promise<string> | undefined; // verified against for unknown emails so timing doesn't reveal them

export async function registerAuth(app: FastifyInstance<any, any, any, any, any>, db: PrismaClient) {
  const secure = process.env.NODE_ENV === 'production';
  const cookie = { httpOnly: true, secure, sameSite: 'strict' as const };

  async function issue(reply: FastifyReply, userId: string, familyId = randomUUID()) {
    const raw = randomBytes(32).toString('base64url');
    await db.refreshToken.create({ data: { userId, familyId, tokenHash: sha(raw), expiresAt: new Date(Date.now() + REFRESH_DAYS * 864e5) } });
    reply.setCookie('at', app.jwt.sign({ sub: userId }, { expiresIn: '10m' }), { ...cookie, path: '/', maxAge: 600 });
    reply.setCookie('rt', raw, { ...cookie, path: '/auth', maxAge: REFRESH_DAYS * 86400 });
  }
  const limit = (max: number) => ({ rateLimit: { max, timeWindow: '1 minute' } });
  const guard = { onRequest: [async (req: any, reply: FastifyReply) => { try { await req.jwtVerify(); } catch { reply.code(401).send({ error: 'unauthorized' }); } }] };

  app.post('/auth/register', { config: limit(5) }, async (req, reply) => {
    const b = RegisterSchema.parse(req.body);
    const eh = emailHash(b.email);
    if (await db.user.findUnique({ where: { emailHash: eh } })) return reply.code(409).send({ error: 'unavailable' });
    const u = await db.user.create({ data: {
      emailHash: eh, authVerifier: await hash(b.authKey, ARGON),
      vaultSalt: b.envelope.salt, wrappedMek: b.envelope.wrappedMek, wrappedMekRecovery: b.envelope.wrappedMekRecovery, kdfIterations: b.envelope.kdfIterations } });
    await issue(reply, u.id);
    return reply.code(201).send({ userId: u.id });
  });

  app.post('/auth/login', { config: limit(5) }, async (req, reply) => {
    const b = LoginSchema.parse(req.body);
    const u = await db.user.findUnique({ where: { emailHash: emailHash(b.email) } });
    dummy ??= hash(randomBytes(16).toString('base64'), ARGON);
    const ok = await verify(u?.authVerifier ?? (await dummy), b.authKey);
    if (!u || !ok) return reply.code(401).send({ error: 'invalid_credentials' });
    if (u.mfaEnabled) {
      if (!b.totp) return reply.code(401).send({ error: 'mfa_required' });
      if (!u.totpSecretEnc || !totpVerify(openSecret(u.totpSecretEnc), b.totp)) return reply.code(401).send({ error: 'invalid_credentials' });
    }
    await issue(reply, u.id);
    return { userId: u.id, envelope: { salt: u.vaultSalt, wrappedMek: u.wrappedMek, wrappedMekRecovery: u.wrappedMekRecovery, kdfIterations: u.kdfIterations } };
  });

  // Rotating refresh: each token works once. Presenting a used token = theft signal -> revoke the whole session family.
  app.post('/auth/refresh', { config: limit(30) }, async (req, reply) => {
    const raw = (req.cookies as Record<string, string | undefined>).rt;
    if (!raw) return reply.code(401).send({ error: 'unauthorized' });
    const row = await db.refreshToken.findUnique({ where: { tokenHash: sha(raw) } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) return reply.code(401).send({ error: 'unauthorized' });
    const { count } = await db.refreshToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!count) {
      await db.refreshToken.updateMany({ where: { familyId: row.familyId }, data: { revokedAt: new Date() } });
      return reply.code(401).send({ error: 'unauthorized' });
    }
    await issue(reply, row.userId, row.familyId);
    return reply.code(204).send();
  });

  app.post('/auth/logout', async (req, reply) => {
    const raw = (req.cookies as Record<string, string | undefined>).rt;
    const row = raw ? await db.refreshToken.findUnique({ where: { tokenHash: sha(raw) } }) : null;
    if (row) await db.refreshToken.updateMany({ where: { familyId: row.familyId }, data: { revokedAt: new Date() } });
    return reply.clearCookie('at', { path: '/' }).clearCookie('rt', { path: '/auth' }).code(204).send();
  });

  app.post('/auth/totp/setup', { ...guard, config: limit(5) }, async (req: any, reply) => {
    const u = await db.user.findUnique({ where: { id: req.user.sub } });
    if (!u || u.mfaEnabled) return reply.code(409).send({ error: 'unavailable' });
    const s = newSecret();
    await db.user.update({ where: { id: u.id }, data: { totpSecretEnc: sealSecret(s) } });
    return { secret: b32enc(s), uri: otpauthUri(s) }; // shown once; the client renders the QR locally
  });
  app.post('/auth/totp/enable', { ...guard, config: limit(5) }, async (req: any, reply) => {
    const { code } = TotpCodeSchema.parse(req.body);
    const u = await db.user.findUnique({ where: { id: req.user.sub } });
    if (!u?.totpSecretEnc || !totpVerify(openSecret(u.totpSecretEnc), code)) return reply.code(400).send({ error: 'invalid_code' });
    await db.user.update({ where: { id: u.id }, data: { mfaEnabled: true } });
    return reply.code(204).send();
  });
}
