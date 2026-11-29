import { useMemo, useState } from 'react';
import { Lock, Unlock, ShieldCheck } from 'lucide-react';
import { Vault } from './crypto/vault';
import { isProtected } from '@ghosttrail/shared';

type Item = { id: string; name: string; category: string; status: 'action_needed' | 'keep_active' | 'erasure_requested' };
const demo: Item[] = [
  { id: '1', name: 'peoplefinder.example', category: 'broker', status: 'action_needed' },
  { id: '2', name: 'mybank.example', category: 'banking', status: 'action_needed' },
  { id: '3', name: 'oldforum.example', category: 'social', status: 'action_needed' },
];

function Ring({ score }: { score: number }) {
  const r = 52, c = 2 * Math.PI * r;
  return (<svg viewBox="0 0 120 120" className="h-36 w-36" role="img" aria-label={`Exposure score ${score} of 100`}>
    <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-slate-200 dark:stroke-slate-700" />
    <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 60 60)" className="stroke-red-600" />
    <text x="60" y="66" textAnchor="middle" className="fill-current text-3xl font-semibold">{score}</text></svg>);
}

export default function App() {
  const vault = useMemo(() => new Vault(5 * 60_000, setUnlocked), []);
  const [unlocked, setUnlocked] = useState(false);
  const [items, setItems] = useState(demo);
  const [confirm, setConfirm] = useState<Item | null>(null);
  const [typed, setTyped] = useState('');
  const queue = (i: Item) => setItems(xs => xs.map(x => (x.id === i.id ? { ...x, status: 'erasure_requested' } : x)));
  const act = (i: Item) => (isProtected(i.category) ? setConfirm(i) : queue(i));
  const score = Math.min(100, items.filter(i => i.status === 'action_needed').length * 24 + 4);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-200 px-6 py-3 dark:border-slate-800">
        <h1 className="text-lg font-semibold">GhostTrail</h1>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm ${unlocked ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>
            {unlocked ? <Unlock size={14} /> : <Lock size={14} />}{unlocked ? 'Vault Unlocked (AES-256-GCM Local)' : 'Vault Locked'}</span>
          <button onClick={() => vault.lock()} disabled={!unlocked} className="rounded-md border px-3 py-1 text-sm disabled:opacity-40">Lock Vault</button>
          {!unlocked && <button onClick={() => vault.create(prompt('Choose a vault passphrase (12+ chars)') ?? '')} className="rounded-md bg-slate-900 px-3 py-1 text-sm text-white dark:bg-white dark:text-slate-900">Unlock</button>}
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-8 p-6">
        <section className="flex items-center gap-8"><Ring score={score} />
          <div><h2 className="text-xl font-semibold">Privacy exposure</h2>
            <p className="max-w-prose text-slate-600 dark:text-slate-400">Based on open broker listings, breached accounts and unrevoked app access. Nothing is sent until you approve it.</p></div></section>
        <section aria-label="Action queue"><h2 className="mb-3 text-lg font-semibold">Action needed</h2>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">{items.map(i => (
            <li key={i.id} className="flex items-center justify-between py-3">
              <span>{i.name} {isProtected(i.category) && <span className="ml-2 rounded bg-slate-200 px-2 text-xs text-slate-800"><ShieldCheck className="mr-1 inline" size={12} />Protected</span>}</span>
              {i.status === 'erasure_requested' ? <span className="text-amber-700">Erasure requested, awaiting reply</span>
                : <button onClick={() => act(i)} className="rounded-md border px-3 py-1 text-sm">Request erasure</button>}</li>))}</ul></section>
      </main>
      {confirm && (<div role="dialog" aria-modal className="fixed inset-0 grid place-items-center bg-black/50 p-4"><div className="w-full max-w-md space-y-3 rounded-lg bg-white p-5 text-slate-900">
        <h3 className="font-semibold">Delete a protected account?</h3>
        <p className="text-sm">{confirm.name} is a {confirm.category} account. Erasure may lock you out permanently. Type <b>{confirm.name}</b> to continue.</p>
        <input value={typed} onChange={e => setTyped(e.target.value)} className="w-full rounded border p-2" aria-label="Type the domain to confirm" />
        <div className="flex justify-end gap-2"><button onClick={() => { setConfirm(null); setTyped(''); }} className="px-3 py-1">Cancel</button>
          <button disabled={typed !== confirm.name} onClick={() => { queue(confirm); setConfirm(null); setTyped(''); }} className="rounded bg-red-700 px-3 py-1 text-white disabled:opacity-40">Queue erasure</button></div></div></div>)}
    </div>);
}
