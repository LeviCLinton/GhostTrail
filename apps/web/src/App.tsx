import { useMemo, useState } from 'react';
import { Vault } from './crypto/vault';
import { Header, Hero, Queue, Pipeline, Transparency, PassDialog } from './components';
import { demoItems, dueIn, type Item } from './model';

export default function App() {
  const [unlocked, setUnlocked] = useState(false);
  const vault = useMemo(() => new Vault(5 * 60_000, setUnlocked), []);
  const [items, setItems] = useState<Item[]>(demoItems);
  const [q, setQ] = useState('');
  const [info, setInfo] = useState(false), [ask, setAsk] = useState(false), [scanning, setScanning] = useState(false);
  const patch = (ids: string[], f: (i: Item) => Partial<Item>) => setItems(xs => xs.map(x => (ids.includes(x.id) ? { ...x, ...f(x) } : x)));

  const scan = () => {
    setScanning(true);
    setTimeout(() => {
      setItems(xs => (xs.some(x => x.id === 'n1') ? xs : [...xs, { id: 'n1', name: 'newlisting.example', category: 'broker', jurisdiction: 'CCPA', risk: 'high', status: 'action_needed' }]));
      setScanning(false);
    }, 1500);
  };
  const advance = (id: string) => patch([id], i => ({ stage: (i.stage ?? 0) + 1, ...((i.stage ?? 0) + 1 === 4 ? { status: 'verified_removed' as const } : {}) }));

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header unlocked={unlocked} q={q} setQ={setQ} onLock={() => vault.lock()} onUnlock={() => setAsk(true)} onInfo={() => setInfo(true)} />
      <main className="mx-auto max-w-5xl space-y-10 p-6">
        <Hero items={items} scanning={scanning} onScan={scan} onReview={() => document.getElementById('queue')?.scrollIntoView({ behavior: 'smooth' })} />
        <Queue items={items} unlocked={unlocked} q={q}
          onApprove={ids => patch(ids, i => ({ status: 'erasure_requested', stage: 0, dueAt: dueIn(i.jurisdiction) }))}
          onProtect={ids => patch(ids, () => ({ protected: true }))}
          onSnooze={ids => patch(ids, () => ({ snoozed: true }))} />
        <Pipeline items={items} unlocked={unlocked} onAdvance={advance} />
      </main>
      <Transparency open={info} onClose={() => setInfo(false)} events={vault.events} />
      {ask && <PassDialog onClose={() => setAsk(false)} onSubmit={async p => { await vault.create(p); setAsk(false); }} />}
    </div>
  );
}
