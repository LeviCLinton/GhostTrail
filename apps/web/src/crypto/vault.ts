// Zero-knowledge vault: native Web Crypto only. The server never sees the passphrase,
// the MEK, or the recovery key. Only the HKDF-derived authKey leaves the browser.
const enc = new TextEncoder(), dec = new TextDecoder();
const ITER = 600_000, SALT = 32, IV = 12;
const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; new Uint8Array(b as ArrayBuffer).forEach(x => (s += String.fromCharCode(x))); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const hex = (u: Uint8Array) => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => Uint8Array.from(s.replace(/[^0-9a-f]/gi, '').match(/../g) ?? [], h => parseInt(h, 16));

export interface VaultEnvelope { salt: string; wrappedMek: string; wrappedMekRecovery: string; kdfIterations: number }
export interface Sealed { iv: string; ciphertext: string }
export type VaultEvent = { at: string; type: 'created' | 'unlocked' | 'locked' | 'idle_lock' | 'recovered' };

async function derive(passphrase: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: salt as BufferSource, iterations: ITER }, base, 512);
  const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey', 'deriveBits']);
  const p = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0) } as const;
  const kek = await crypto.subtle.deriveKey({ ...p, info: enc.encode('ghosttrail/v1/kek') }, hk, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  const auth = await crypto.subtle.deriveBits({ ...p, info: enc.encode('ghosttrail/v1/auth') }, hk, 256);
  return { kek, authKey: b64(auth) };
}
async function wrap(mek: CryptoKey, kek: CryptoKey) {
  const iv = rand(IV);
  return b64(new Uint8Array([...iv, ...new Uint8Array(await crypto.subtle.wrapKey('raw', mek, kek, { name: 'AES-GCM', iv }))]));
}
async function unwrap(blob: string, kek: CryptoKey) {
  const u = unb64(blob);
  // extractable:false => the unlocked key can encrypt/decrypt but can never be exported
  return crypto.subtle.unwrapKey('raw', u.slice(IV), kek, { name: 'AES-GCM', iv: u.slice(0, IV) }, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const recoveryKek = (r: string) => crypto.subtle.importKey('raw', unhex(r), 'AES-GCM', false, ['wrapKey', 'unwrapKey']);

export class Vault {
  private mek: CryptoKey | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly events: VaultEvent[] = [];
  constructor(private idleMs = 5 * 60_000, private onChange: (unlocked: boolean) => void = () => {}) {
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.lock());
  }
  get unlocked() { return this.mek !== null; }
  private log(type: VaultEvent['type']) { this.events.push({ at: new Date().toISOString(), type }); }
  private open(k: CryptoKey) { this.mek = k; this.touch(); this.onChange(true); }
  private touch() { clearTimeout(this.timer); this.timer = setTimeout(() => this.lock('idle_lock'), this.idleMs); }

  /** Creates a vault. Returns the envelope + authKey for the server and a one-time recoveryKey to show the user. */
  async create(passphrase: string) {
    const salt = rand(SALT);
    const { kek, authKey } = await derive(passphrase, salt);
    const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const recoveryKey = hex(rand(32)).match(/.{8}/g)!.join('-');
    const envelope: VaultEnvelope = {
      salt: b64(salt), kdfIterations: ITER,
      wrappedMek: await wrap(fresh, kek),
      wrappedMekRecovery: await wrap(fresh, await recoveryKek(recoveryKey)),
    };
    this.open(await unwrap(envelope.wrappedMek, kek)); // re-import non-extractable; `fresh` goes out of scope
    this.log('created');
    return { envelope, authKey, recoveryKey };
  }
  async unlock(passphrase: string, env: VaultEnvelope) {
    const { kek } = await derive(passphrase, unb64(env.salt));
    this.open(await unwrap(env.wrappedMek, kek)); // throws on wrong passphrase (GCM tag fails)
    this.log('unlocked');
  }
  /** Recover with the recovery key, then re-wrap under a new passphrase. */
  async recover(recoveryKey: string, newPassphrase: string, env: VaultEnvelope) {
    const tmp = await crypto.subtle.unwrapKey('raw', unb64(env.wrappedMekRecovery).slice(IV), await recoveryKek(recoveryKey),
      { name: 'AES-GCM', iv: unb64(env.wrappedMekRecovery).slice(0, IV) }, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const salt = rand(SALT); const { kek, authKey } = await derive(newPassphrase, salt);
    const next = { ...env, salt: b64(salt), wrappedMek: await wrap(tmp, kek) };
    this.open(await unwrap(next.wrappedMek, kek)); this.log('recovered');
    return { envelope: next, authKey };
  }
  lock(reason: 'locked' | 'idle_lock' = 'locked') {
    if (!this.mek) return;
    this.mek = null; clearTimeout(this.timer); this.log(reason); this.onChange(false);
  }
  private aad(userId: string, recordId: string) { return enc.encode(`gt1|${userId}|${recordId}`); }
  async seal(userId: string, recordId: string, data: unknown): Promise<Sealed> {
    if (!this.mek) throw new Error('Vault is locked');
    this.touch();
    const iv = rand(IV);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: this.aad(userId, recordId), tagLength: 128 }, this.mek, enc.encode(JSON.stringify(data)));
    return { iv: b64(iv), ciphertext: b64(ct) };
  }
  async open_<T = unknown>(userId: string, recordId: string, s: Sealed): Promise<T> {
    if (!this.mek) throw new Error('Vault is locked');
    this.touch();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv), additionalData: this.aad(userId, recordId), tagLength: 128 }, this.mek, unb64(s.ciphertext));
    return JSON.parse(dec.decode(pt));
  }
}
