import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { Redis } from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { EncryptedRecordSchema, IdParam } from '@ghosttrail/shared';
import { buildLogger } from './logger.js';
import { registerAuth } from './auth.js';

const prisma = new PrismaClient();
const app = Fastify({ loggerInstance: buildLogger(), bodyLimit: 256_000, disableRequestLogging: true });
await app.register(cookie);
await app.register(jwt, { secret: process.env.JWT_SECRET!, cookie: { cookieName: 'at', signed: false }, sign: { expiresIn: '10m' } });
await app.register(rateLimit, { global: true, max: 120, timeWindow: '1 minute', redis: new Redis(process.env.REDIS_URL!) });

await registerAuth(app, prisma);
app.decorate('auth', async (req: any, reply: any) => { try { await req.jwtVerify(); } catch { reply.code(401).send({ error: 'unauthorized' }); } });
const uid = (req: any): string => req.user.sub;
const guard = { onRequest: [(app as any).auth] };

app.get('/records', guard, async req => prisma.record.findMany({ where: { userId: uid(req) }, orderBy: { updatedAt: 'desc' }, take: 500 }));
app.post('/records', { ...guard, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
  const body = EncryptedRecordSchema.parse(req.body);
  return reply.code(201).send(await prisma.record.create({ data: { ...body, userId: uid(req) } }));
});
// IDOR defence: ownership is part of the WHERE clause on every read/update/delete.
app.get('/records/:id', guard, async (req, reply) => {
  const { id } = IdParam.parse(req.params);
  const r = await prisma.record.findFirst({ where: { id, userId: uid(req) } });
  return r ?? reply.code(404).send({ error: 'not_found' });
});
app.put('/records/:id', guard, async (req, reply) => {
  const { id } = IdParam.parse(req.params); const body = EncryptedRecordSchema.parse(req.body);
  const { count } = await prisma.record.updateMany({ where: { id, userId: uid(req) }, data: body });
  return count ? { ok: true } : reply.code(404).send({ error: 'not_found' });
});
app.delete('/records/:id', guard, async (req, reply) => {
  const { id } = IdParam.parse(req.params);
  const { count } = await prisma.record.deleteMany({ where: { id, userId: uid(req) } });
  return count ? reply.code(204).send() : reply.code(404).send({ error: 'not_found' });
});
// Cryptographic purge: cascade removes records, tickets (relay aliases).
app.delete('/account', { ...guard, config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (req, reply) => {
  await prisma.user.delete({ where: { id: uid(req) } }); return reply.clearCookie('at').code(204).send();
});
app.setErrorHandler((err, _req, reply) => {
  if (err instanceof z.ZodError) return reply.code(400).send({ error: 'invalid_input' });
  app.log.error({ err }, 'unhandled'); reply.code(500).send({ error: 'internal' });
});
await app.listen({ host: '0.0.0.0', port: 3000 });
