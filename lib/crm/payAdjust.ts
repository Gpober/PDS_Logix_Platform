import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';

// Two things about a pay date that a person decides, not a formula:
//   - whether the Pensacola rent comes off that date's checks, and
//   - how many condition reports Luis Bonilla is paid for on it.
// Saved per pay date in app_settings, so they stick and anyone can see them.

export const PENSACOLA_RENT = 2800;
export const PENSACOLA_CREW: readonly string[] = ['Mackenson Fatal', 'Jean Ernst Petit', 'Jean Clauda Richard'];
export const CR_BONUS_PERSON = 'Luis Bonilla';
export const CR_BONUS_RATE = 10.5;

export interface RunAdjust {
  rent: boolean;        // take the rent off the Pensacola checks on this pay date
  bonillaCrs: number;   // condition reports Bonilla is paid for on this pay date
}

export interface PersonAdjust { amount: number; note: string }

const key = (payDate: string) => `pay_run:${payDate}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
export const rentShare = () => round2(PENSACOLA_RENT / PENSACOLA_CREW.length);

export async function getRunAdjust(payDate: string): Promise<RunAdjust> {
  const none = { rent: false, bonillaCrs: 0 };
  if (!serviceConfigured()) return none;
  const { data } = await createServiceSupabase().from('app_settings').select('value').eq('key', key(payDate)).maybeSingle();
  if (!data?.value) return none;
  try {
    const v = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
    const crs = Number(v?.bonillaCrs);
    return { rent: v?.rent === true, bonillaCrs: Number.isFinite(crs) && crs > 0 ? Math.floor(crs) : 0 };
  } catch {
    return none;
  }
}

export async function saveRunAdjust(payDate: string, patch: Partial<RunAdjust>): Promise<void> {
  if (!serviceConfigured()) throw new Error('This cannot be saved right now.');
  const next = { ...(await getRunAdjust(payDate)), ...patch };
  const { error } = await createServiceSupabase()
    .from('app_settings')
    .upsert({ key: key(payDate), value: JSON.stringify(next), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}

/** What the saved choices mean for one person's check. Null when nothing applies to them. */
export function adjustFor(name: string | null, adj: RunAdjust): PersonAdjust | null {
  if (!name) return null;
  if (adj.rent && PENSACOLA_CREW.includes(name)) return { amount: -rentShare(), note: `less $${rentShare().toFixed(2)} rent` };
  if (adj.bonillaCrs > 0 && name === CR_BONUS_PERSON) {
    return { amount: round2(adj.bonillaCrs * CR_BONUS_RATE), note: `${adj.bonillaCrs} condition report${adj.bonillaCrs === 1 ? '' : 's'} × $${CR_BONUS_RATE.toFixed(2)}` };
  }
  return null;
}
