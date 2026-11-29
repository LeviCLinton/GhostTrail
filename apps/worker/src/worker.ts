import { Worker } from 'bullmq';
import { chromium } from 'playwright';
import { privateDecrypt, constants } from 'node:crypto';
import registry from './registry.json' with { type: 'json' };

// Job data is RSA-OAEP ciphertext only. Plaintext lives in RAM, is zeroed in `finally`.
const priv = Buffer.from(process.env.WORKER_PRIVATE_KEY_B64!, 'base64');
new Worker('optout', async job => {
  const raw = privateDecrypt({ key: priv, oaepHash: 'sha256', padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(job.data.sealed, 'base64'));
  try {
    const p = JSON.parse(raw.toString('utf8')) as { domain: string; email: string };
    const cfg = (registry.brokers as any)[p.domain]; if (!cfg) throw new Error('unknown_broker');
    const b = await chromium.launch(); const page = await b.newPage();
    try {
      await page.goto(cfg.optOutUrl);
      for (const s of cfg.steps) {
        if (s.fill) await page.fill(s.fill, (p as any)[s.from]);
        else if (s.click) await page.click(s.click);
        else if (s.expectText) await page.getByText(s.expectText).waitFor({ timeout: 15000 });
      }
      return { ok: true, at: Date.now() }; // receipt only; client encrypts it into the vault
    } finally { await b.close(); }
  } finally { raw.fill(0); }
}, { connection: { url: process.env.REDIS_URL! }, concurrency: 2, removeOnComplete: { count: 0 }, removeOnFail: { count: 0 } });
