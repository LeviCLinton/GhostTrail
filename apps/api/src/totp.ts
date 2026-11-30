import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const b32enc = (b: Buffer) => {
  let bits = '', out = '';
  for (const x of b) bits += x.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
};
export const newSecret = () => randomBytes(20);

/** RFC 6238 TOTP (HMAC-SHA1, 30s step). */
export function totp(secret: Buffer, at = Date.now(), digits = 6) {
  const ctr = Buffer.alloc(8);
  ctr.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', secret).update(ctr).digest();
  const o = h[h.length - 1] & 15;
  const n = (((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 10 ** digits;
  return String(n).padStart(digits, '0');
}
export function totpVerify(secret: Buffer, code: string, at = Date.now()) {
  let ok = false;
  for (const w of [-1, 0, 1]) { // ±30s clock drift; no early exit
    const c = Buffer.from(totp(secret, at + w * 30_000)), d = Buffer.from(code);
    if (c.length === d.length && timingSafeEqual(c, d)) ok = true;
  }
  return ok;
}
export const otpauthUri = (secret: Buffer) => `otpauth://totp/GhostTrail?secret=${b32enc(secret)}&issuer=GhostTrail&digits=6&period=30`;

const key = () => Buffer.from(process.env.TOTP_KEY ?? '', 'base64'); // 32 bytes, from your secrets manager
export function sealSecret(secret: Buffer) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(secret), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
export function openSecret(blob: string) {
  const u = Buffer.from(blob, 'base64'), d = createDecipheriv('aes-256-gcm', key(), u.subarray(0, 12));
  d.setAuthTag(u.subarray(12, 28));
  return Buffer.concat([d.update(u.subarray(28)), d.final()]);
}
