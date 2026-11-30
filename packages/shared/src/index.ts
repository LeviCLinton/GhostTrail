import { z } from 'zod';

export const CRYPTO = {
  kdf: 'PBKDF2-SHA512', iterations: 600_000, saltBytes: 32, ivBytes: 12,
  hkdfInfo: { kek: 'ghosttrail/v1/kek', auth: 'ghosttrail/v1/auth' },
} as const;

export const PROTECTED_CATEGORIES = ['banking','government','primary_email','cloud_storage','domain_registrar'] as const;
export const isProtected = (c: string) => (PROTECTED_CATEGORIES as readonly string[]).includes(c);

export const b64 = z.string().max(65536).regex(/^[A-Za-z0-9+/=]+$/);
export const EncryptedRecordSchema = z.object({
  kind: z.enum(['account','broker_hit','oauth_app','erasure','note']),
  iv: b64, ciphertext: b64,
  status: z.enum(['action_needed','keep_active','revoke_access','erasure_requested','verified_removed']),
  domainHash: z.string().length(64).regex(/^[a-f0-9]+$/).optional(), // HMAC of domain, never the domain
}).strict();
export const IdParam = z.object({ id: z.string().uuid() }).strict();

export type Jurisdiction = 'GDPR' | 'CCPA' | 'KENYA_DPA';
export const LEGAL_WINDOW_DAYS: Record<Jurisdiction, number> = { GDPR: 30, CCPA: 45, KENYA_DPA: 30 };

const T: Record<Jurisdiction, string> = {
  GDPR: 'Under Article 17 of the GDPR (Right to Erasure), I request that you erase all personal data you hold about me without undue delay and within one month (Art. 12(3)). Please also notify any recipients of the data (Art. 19).',
  CCPA: 'Under the California Consumer Privacy Act as amended by the CPRA (Cal. Civ. Code §1798.105), I request that you delete all personal information you have collected about me and direct your service providers to do the same. You must respond within 45 days (§1798.130).',
  KENYA_DPA: 'Under section 40 of the Kenya Data Protection Act, 2019 (right to erasure), I request that you erase or destroy the personal data you hold about me. Please respond within the period set by the Act (30 days) and confirm in writing.',
};
export function erasureLetter(j: Jurisdiction, o: { company: string; identifiers: string[]; relayAddress: string }) {
  return `To: Data Protection Officer, ${o.company}\n\nSubject: Erasure request\n\n${T[j]}\n\nIdentifiers to match:\n${o.identifiers.map(i => `- ${i}`).join('\n')}\n\nReply only to: ${o.relayAddress}\nIf you need to verify my identity, tell me what you require.`;
}

// ---- Auth ----
const b64k = z.string().min(32).max(128).regex(/^[A-Za-z0-9+/=]+$/);
export const VaultEnvelopeSchema = z.object({
  salt: b64, wrappedMek: b64, wrappedMekRecovery: b64, kdfIterations: z.number().int().min(600_000).max(10_000_000),
}).strict();
export const RegisterSchema = z.object({ email: z.string().email().max(254), authKey: b64k, envelope: VaultEnvelopeSchema }).strict();
export const LoginSchema = z.object({ email: z.string().email().max(254), authKey: b64k, totp: z.string().regex(/^\d{6}$/).optional() }).strict();
export const TotpCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
