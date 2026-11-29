import { describe, it, expect } from 'vitest';
import { Vault } from '../apps/web/src/crypto/vault';
import { buildLogger } from '../apps/api/src/logger';
import { Writable } from 'node:stream';

describe('vault', () => {
  it('round-trips and uses a unique IV per record', async () => {
    const v = new Vault(); await v.create('correct horse battery staple');
    const a = await v.seal('u1', 'r1', { email: 'a@b.com' }), b = await v.seal('u1', 'r1', { email: 'a@b.com' });
    expect(a.iv).not.toBe(b.iv);
    expect(await v.open_('u1', 'r1', a)).toEqual({ email: 'a@b.com' });
  });
  it('rejects AAD tampering (record swap / user swap)', async () => {
    const v = new Vault(); await v.create('pw-pw-pw-pw'); const s = await v.seal('u1', 'r1', { x: 1 });
    await expect(v.open_('u1', 'r2', s)).rejects.toThrow();
    await expect(v.open_('u2', 'r1', s)).rejects.toThrow();
  });
  it('rejects flipped ciphertext bits', async () => {
    const v = new Vault(); await v.create('pw-pw-pw-pw'); const s = await v.seal('u1', 'r1', { x: 1 });
    const bad = { ...s, ciphertext: (s.ciphertext[0] === 'A' ? 'B' : 'A') + s.ciphertext.slice(1) };
    await expect(v.open_('u1', 'r1', bad)).rejects.toThrow();
  });
  it('wrong passphrase fails; lock wipes access; recovery key works', async () => {
    const v = new Vault(); const { envelope, recoveryKey } = await v.create('right-pass-phrase');
    const s = await v.seal('u', 'r', { n: 1 }); v.lock();
    await expect(v.seal('u', 'r', {})).rejects.toThrow('locked');
    const w = new Vault(); await expect(w.unlock('wrong', envelope)).rejects.toThrow();
    await w.recover(recoveryKey, 'new-pass-phrase', envelope);
    expect(await w.open_('u', 'r', s)).toEqual({ n: 1 });
  });
  it('MEK is non-extractable', async () => {
    const v = new Vault(); await v.create('pw-pw-pw-pw');
    await expect(crypto.subtle.exportKey('raw', (v as any).mek)).rejects.toThrow();
  });
});

describe('zero-PII logging', () => {
  it('redacts secrets and bodies', async () => {
    let out = ''; const log = buildLogger(new Writable({ write(c, _e, cb) { out += c; cb(); } }));
    log.info({ req: { headers: { authorization: 'Bearer SECRET', cookie: 'sid=SECRET' }, body: { email: 'victim@x.com' }, url: '/a?token=SECRET' }, email: 'victim@x.com', ip: '1.2.3.4' }, 'hit');
    expect(out).not.toMatch(/SECRET|victim@x\.com|1\.2\.3\.4/);
  });
});
