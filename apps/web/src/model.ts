import { isProtected, LEGAL_WINDOW_DAYS, type Jurisdiction } from '@ghosttrail/shared';

export type Jur = Jurisdiction;
export type Status = 'action_needed' | 'keep_active' | 'revoke_access' | 'erasure_requested' | 'verified_removed';
export type Risk = 'high' | 'medium' | 'low';
export interface Item {
  id: string; name: string; category: string; jurisdiction: Jur; risk: Risk; status: Status;
  stage?: number; dueAt?: number; protected?: boolean; snoozed?: boolean;
}
export const STAGES = ['Drafted', 'Dispatched', 'Awaiting DPO/Broker', 'Verification Needed', 'Verified Removed', '30-Day Re-Scan Active'];
export const TABS: { id: Status; label: string }[] = [
  { id: 'action_needed', label: 'Action Needed' }, { id: 'keep_active', label: 'Keep Active' },
  { id: 'revoke_access', label: 'Revoke Access' }, { id: 'erasure_requested', label: 'Erasure Requested' },
];
export const prot = (i: Item) => !!i.protected || isProtected(i.category);
export const daysLeft = (i: Item) => Math.ceil(((i.dueAt ?? Date.now()) - Date.now()) / 86_400_000);
export const dueIn = (j: Jur) => Date.now() + LEGAL_WINDOW_DAYS[j] * 86_400_000;

const D = 86_400_000;
export const demoItems = (): Item[] => [
  { id: 'a1', name: 'peoplefinder.example', category: 'broker', jurisdiction: 'CCPA', risk: 'high', status: 'action_needed' },
  { id: 'a2', name: 'datahunt.example', category: 'broker', jurisdiction: 'CCPA', risk: 'high', status: 'action_needed' },
  { id: 'a3', name: 'mybank.example', category: 'banking', jurisdiction: 'KENYA_DPA', risk: 'medium', status: 'action_needed' },
  { id: 'a4', name: 'oldforum.example', category: 'social', jurisdiction: 'GDPR', risk: 'low', status: 'action_needed' },
  { id: 'r1', name: 'quizapp.example (Sign in with Google)', category: 'oauth', jurisdiction: 'GDPR', risk: 'medium', status: 'revoke_access' },
  { id: 'k1', name: 'revenue-portal.example', category: 'government', jurisdiction: 'KENYA_DPA', risk: 'low', status: 'keep_active' },
  { id: 'e1', name: 'adbroker.example', category: 'broker', jurisdiction: 'GDPR', risk: 'high', status: 'erasure_requested', stage: 2, dueAt: Date.now() + 12 * D },
  { id: 'e2', name: 'oldshop.example', category: 'social', jurisdiction: 'GDPR', risk: 'medium', status: 'erasure_requested', stage: 3, dueAt: Date.now() - 3 * D },
  { id: 'v1', name: 'listing.example', category: 'broker', jurisdiction: 'CCPA', risk: 'high', status: 'verified_removed', stage: 5, dueAt: Date.now() + 20 * D },
];

/** Explainable 0-100 score: every point is traceable to a line in `parts`. */
export function scoreOf(items: Item[]) {
  const live = items.filter(i => !i.snoozed);
  const n = (f: (i: Item) => boolean) => live.filter(f).length;
  const parts = [
    { label: 'Exposed data brokers', points: n(i => i.category === 'broker' && i.status === 'action_needed') * 14 },
    { label: 'Unrevoked app permissions', points: n(i => i.category === 'oauth' && i.status === 'revoke_access') * 6 },
    { label: 'Other accounts awaiting a decision', points: n(i => i.category !== 'broker' && i.category !== 'oauth' && i.status === 'action_needed') * 5 },
    { label: 'Open erasure requests', points: n(i => i.status === 'erasure_requested') * 3 },
    { label: 'Overdue legal deadlines', points: n(i => i.status === 'erasure_requested' && daysLeft(i) < 0) * 8 },
  ];
  return { score: Math.min(100, parts.reduce((s, p) => s + p.points, 0)), parts };
}
