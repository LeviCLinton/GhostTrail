import { useState, type ReactNode } from 'react';
import { Lock, Unlock, Search, ShieldCheck, X, Scan, Clock } from 'lucide-react';
import { erasureLetter } from '@ghosttrail/shared';
import type { VaultEvent } from './crypto/vault';
import { STAGES, TABS, daysLeft, prot, scoreOf, type Item, type Status } from './model';

const btn = 'rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800';
const primary = 'rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200';
const card = 'rounded-lg border border-slate-200 p-4 dark:border-slate-800';

function Badge({ tone, children }: { tone: 'emerald' | 'amber' | 'red' | 'slate'; children: ReactNode }) {
  const c = { emerald: 'bg-emerald-100 text-emerald-900', amber: 'bg-amber-100 text-amber-900', red: 'bg-red-100 text-red-900', slate: 'bg-slate-200 text-slate-800' }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}
const riskTone = { high: 'red', medium: 'amber', low: 'slate' } as const;
export const mask = (i: Item, unlocked: boolean) => (unlocked ? i.name : '••••••••••••');

export function Header(p: { unlocked: boolean; q: string; setQ: (s: string) => void; onLock: () => void; onUnlock: () => void; onInfo: () => void }) {
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-6 py-3 dark:border-slate-800">
      <h1 className="mr-2 text-lg font-semibold">GhostTrail</h1>
      <span aria-live="polite" className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm ${p.unlocked ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>
        {p.unlocked ? <Unlock size={14} /> : <Lock size={14} />}{p.unlocked ? 'Vault Unlocked (AES-256-GCM Local)' : 'Vault Locked'}
      </span>
      <label className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
        <Search size={14} className="absolute left-2.5 top-2.5 text-slate-500" />
        <input value={p.q} onChange={e => p.setQ(e.target.value)} placeholder="Search names" aria-label="Search"
          className="w-full rounded-md border border-slate-300 bg-transparent py-1.5 pl-8 pr-2 text-sm dark:border-slate-700" />
      </label>
      <button className={btn} onClick={p.onInfo}>What stays private?</button>
      {p.unlocked ? <button className={btn} onClick={p.onLock}>Lock Vault</button> : <button className={primary} onClick={p.onUnlock}>Unlock Vault</button>}
    </header>
  );
}

export function Hero({ items, scanning, onScan, onReview }: { items: Item[]; scanning: boolean; onScan: () => void; onReview: () => void }) {
  const { score, parts } = scoreOf(items);
  const r = 52, c = 2 * Math.PI * r, live = items.filter(i => !i.snoozed);
  const count = (f: (i: Item) => boolean) => live.filter(f).length;
  const needs = count(i => i.status === 'action_needed');
  const stats = [
    { label: 'Exposed Brokers', n: count(i => i.category === 'broker' && i.status === 'action_needed'), tone: 'text-red-700' },
    { label: 'Active OAuth Apps', n: count(i => i.category === 'oauth' && i.status !== 'verified_removed'), tone: 'text-amber-700' },
    { label: 'Pending Erasures', n: count(i => i.status === 'erasure_requested'), tone: 'text-amber-700' },
    { label: 'Verified Removed', n: count(i => i.status === 'verified_removed'), tone: 'text-emerald-700' },
  ];
  return (
    <section className="grid gap-6 md:grid-cols-[auto,1fr]">
      <div className="flex flex-col items-center gap-3">
        <svg viewBox="0 0 120 120" className="h-40 w-40" role="img" aria-label={`Privacy exposure score ${score} out of 100`}>
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-slate-200 dark:stroke-slate-700" />
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)}
            transform="rotate(-90 60 60)" className={score > 60 ? 'stroke-red-700' : score > 30 ? 'stroke-amber-600' : 'stroke-emerald-600'} style={{ transition: 'stroke-dashoffset .6s' }} />
          <text x="60" y="68" textAnchor="middle" className="fill-current text-3xl font-semibold">{score}</text>
        </svg>
        <button className={primary} onClick={needs ? onReview : onScan} disabled={scanning}>{scanning ? 'Scanning…' : needs ? 'Review Action Queue' : 'Run Discovery Scan'}</button>
        {needs > 0 && <button className={btn} onClick={onScan} disabled={scanning}><Scan size={14} className="mr-1 inline" />Run Discovery Scan</button>}
      </div>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map(s => <div key={s.label} className={card}><div className={`text-3xl font-semibold ${s.tone}`}>{s.n}</div><div className="text-sm text-slate-600 dark:text-slate-400">{s.label}</div></div>)}
        </div>
        <details className={card}><summary className="cursor-pointer text-sm font-medium">How is this score calculated?</summary>
          <ul className="mt-2 space-y-1 text-sm text-slate-600 dark:text-slate-400">
            {parts.map(x => <li key={x.label} className="flex justify-between"><span>{x.label}</span><span>+{x.points}</span></li>)}
          </ul><p className="mt-2 text-xs text-slate-500">Capped at 100. Nothing is sent anywhere until you approve it.</p></details>
      </div>
    </section>
  );
}

export function Queue(p: { items: Item[]; unlocked: boolean; q: string; onApprove: (ids: string[]) => void; onProtect: (ids: string[]) => void; onSnooze: (ids: string[]) => void }) {
  const [tab, setTab] = useState<Status>('action_needed');
  const [risk, setRisk] = useState(''), [cat, setCat] = useState(''), [jur, setJur] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [review, setReview] = useState(false), [typed, setTyped] = useState('');
  const rows = p.items.filter(i => !i.snoozed && i.status === tab && (!risk || i.risk === risk) && (!cat || i.category === cat) && (!jur || i.jurisdiction === jur)
    && (!p.q || (p.unlocked && i.name.toLowerCase().includes(p.q.toLowerCase()))));
  const chosen = p.items.filter(i => sel.includes(i.id));
  const hasProt = chosen.some(prot);
  const cats = [...new Set(p.items.map(i => i.category))];
  const toggle = (id: string) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const done = () => { setSel([]); setReview(false); setTyped(''); };
  const sel_ = 'rounded-md border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700';
  return (
    <section id="queue" aria-label="Action queue" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-lg font-semibold">Triage queue</h2>
        {TABS.map(t => <button key={t.id} onClick={() => { setTab(t.id); setSel([]); }} aria-pressed={tab === t.id}
          className={`rounded-full px-3 py-1 text-sm ${tab === t.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800'}`}>{t.label} ({p.items.filter(i => !i.snoozed && i.status === t.id).length})</button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Risk" className={sel_} value={risk} onChange={e => setRisk(e.target.value)}><option value="">All risk</option><option>high</option><option>medium</option><option>low</option></select>
        <select aria-label="Category" className={sel_} value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{cats.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="Jurisdiction" className={sel_} value={jur} onChange={e => setJur(e.target.value)}><option value="">All jurisdictions</option><option>GDPR</option><option>CCPA</option><option>KENYA_DPA</option></select>
      </div>
      {!p.unlocked && <p className="rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">Names are hidden while the vault is locked. Unlock it to see and act on items.</p>}
      {sel.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-slate-100 p-2 text-sm dark:bg-slate-800">
          <span>{sel.length} selected</span>
          <button className={btn} disabled={!p.unlocked} onClick={() => setReview(true)}>Approve Selected Erasures</button>
          <button className={btn} disabled={!p.unlocked} onClick={() => { p.onProtect(sel); setSel([]); }}>Mark Protected</button>
          <button className={btn} onClick={() => { p.onSnooze(sel); setSel([]); }}>Snooze</button>
        </div>)}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="text-slate-500"><tr><th className="w-8" /><th>Name</th><th>Category</th><th>Jurisdiction</th><th>Risk</th></tr></thead>
        <tbody>{rows.map(i => (
          <tr key={i.id} className="border-t border-slate-200 dark:border-slate-800">
            <td className="py-2"><input type="checkbox" aria-label={`Select ${mask(i, p.unlocked)}`} checked={sel.includes(i.id)} onChange={() => toggle(i.id)} disabled={!p.unlocked || tab === 'erasure_requested'} /></td>
            <td>{mask(i, p.unlocked)} {prot(i) && <Badge tone="slate"><ShieldCheck size={12} />Protected</Badge>}</td>
            <td>{i.category}</td><td>{i.jurisdiction}</td><td><Badge tone={riskTone[i.risk]}>{i.risk}</Badge></td>
          </tr>))}
          {rows.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Nothing here.</td></tr>}</tbody></table></div>
      {review && (
        <aside role="dialog" aria-modal aria-label="Confirm erasure requests" className="fixed inset-y-0 right-0 z-20 w-full max-w-md space-y-3 overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex justify-between"><h3 className="font-semibold">Review before sending</h3><button aria-label="Close" onClick={() => setReview(false)}><X size={18} /></button></div>
          <p className="text-sm">These requests will be written and queued. You can stop each one from the tracker below before it is dispatched.</p>
          <ul className="text-sm">{chosen.map(i => <li key={i.id} className="flex justify-between border-t py-1 dark:border-slate-800"><span>{i.name}</span><span>{i.jurisdiction}</span></li>)}</ul>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-slate-100 p-3 text-xs dark:bg-slate-800">{erasureLetter(chosen[0]?.jurisdiction ?? 'GDPR', { company: chosen[0]?.name ?? '', identifiers: ['(your identifiers, decrypted from your vault only when sent)'], relayAddress: 'ticket-<id>@relay.yourdomain.com' })}</pre>
          <p className="text-xs text-slate-500">Preview shows the first item. Each request uses its own jurisdiction's wording.</p>
          {hasProt && <div className="rounded-md border border-red-300 p-3 text-sm"><p className="mb-2"><b>Your selection includes protected accounts</b> (e.g. banking, government, primary email). Deleting these can lock you out. Type <b>DELETE</b> to continue.</p>
            <input value={typed} onChange={e => setTyped(e.target.value)} aria-label="Type DELETE to confirm" className="w-full rounded border border-slate-300 bg-transparent p-2 dark:border-slate-700" /></div>}
          <div className="flex justify-end gap-2"><button className={btn} onClick={() => setReview(false)}>Cancel</button>
            <button className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-40" disabled={hasProt && typed !== 'DELETE'} onClick={() => { p.onApprove(sel); done(); }}>Queue {chosen.length} erasure{chosen.length > 1 ? 's' : ''}</button></div>
        </aside>)}
    </section>
  );
}

export function Pipeline({ items, unlocked, onAdvance }: { items: Item[]; unlocked: boolean; onAdvance: (id: string) => void }) {
  const rows = items.filter(i => i.stage !== undefined && (i.status === 'erasure_requested' || i.status === 'verified_removed'));
  return (
    <section aria-label="Erasure pipeline" className="space-y-3">
      <h2 className="text-lg font-semibold">Erasure pipeline</h2>
      {rows.length === 0 && <p className="text-sm text-slate-500">No requests yet. Approved erasures appear here with their legal deadline.</p>}
      {rows.map(i => {
        const d = daysLeft(i), stage = i.stage ?? 0, done = i.status === 'verified_removed';
        return (
          <div key={i.id} className={card}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{mask(i, unlocked)} <span className="text-xs text-slate-500">{i.jurisdiction}</span></span>
              <span className="flex items-center gap-2">
                {done ? <Badge tone="emerald">Verified Removed</Badge> : d < 0 ? <Badge tone="red"><Clock size={12} />Overdue by {-d} days</Badge> : <Badge tone="amber"><Clock size={12} />{d} days left</Badge>}
                {!done && stage < 4 && <button className={btn} onClick={() => onAdvance(i.id)}>Simulate next stage</button>}
              </span>
            </div>
            <ol className="grid grid-cols-6 gap-1 text-center text-[11px]">
              {STAGES.map((s, k) => <li key={s} className={`rounded px-1 py-1.5 ${k < stage ? 'bg-emerald-100 text-emerald-900' : k === stage ? (done ? 'bg-emerald-600 text-white' : d < 0 ? 'bg-red-700 text-white' : 'bg-amber-500 text-white') : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>{s}</li>)}
            </ol>
          </div>);
      })}
    </section>
  );
}

export function Transparency({ open, onClose, events }: { open: boolean; onClose: () => void; events: VaultEvent[] }) {
  if (!open) return null;
  const S = ({ t, children }: { t: string; children: ReactNode }) => <div><h4 className="font-medium">{t}</h4><div className="text-sm text-slate-600 dark:text-slate-400">{children}</div></div>;
  return (
    <aside role="dialog" aria-modal aria-label="Zero-knowledge transparency" className="fixed inset-y-0 right-0 z-30 w-full max-w-md space-y-4 overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex justify-between"><h3 className="text-lg font-semibold">What stays private</h3><button aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <S t="Stays encrypted in your browser">Your passphrase, your encryption key, and the text of every record: names, emails, addresses, notes and letters. They are encrypted before leaving your device.</S>
      <S t="What the server can see">Encrypted blobs, timestamps, status labels, ticket IDs and a one-way hash used to look up a domain. It cannot read what is inside a record.</S>
      <S t="What we cannot do">Recover your passphrase. If you lose it, your recovery key is the only way back in.</S>
      <div><h4 className="mb-1 font-medium">Vault activity (this session)</h4>
        {events.length === 0 ? <p className="text-sm text-slate-500">No events yet.</p> : <ul className="space-y-1 text-sm">{[...events].reverse().map((e, k) => <li key={k} className="flex justify-between"><span>{e.type.replace('_', ' ')}</span><span className="text-slate-500">{new Date(e.at).toLocaleTimeString()}</span></li>)}</ul>}</div>
    </aside>
  );
}

export function PassDialog({ onSubmit, onClose }: { onSubmit: (p: string) => void; onClose: () => void }) {
  const [v, setV] = useState('');
  return (
    <div role="dialog" aria-modal aria-label="Vault passphrase" className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-sm space-y-3 rounded-lg bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
        <h3 className="font-semibold">Vault passphrase</h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">Demo mode: this creates a fresh local vault. Key derivation takes about a second. Use 12+ characters.</p>
        <input type="password" autoFocus value={v} onChange={e => setV(e.target.value)} aria-label="Passphrase" className="w-full rounded border border-slate-300 bg-transparent p-2 dark:border-slate-700" />
        <div className="flex justify-end gap-2"><button className={btn} onClick={onClose}>Cancel</button><button className={primary} disabled={v.length < 12} onClick={() => onSubmit(v)}>Unlock</button></div>
      </div></div>
  );
}
