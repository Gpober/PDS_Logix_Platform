import { chicagoDay } from './trackerData';

export const dayBack = (back: number) => new Date(Date.parse(`${chicagoDay(new Date())}T00:00:00Z`) - back * 86400_000).toISOString().slice(0, 10);


export const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: '7 days' },
  { key: '4weeks', label: '4 weeks' },
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
] as const;
export const VIEWS = [{ key: 'total', label: 'Total' }, { key: 'daily', label: 'Daily' }, { key: 'weekly', label: 'Weekly' }] as const;

export function resolve(key?: string): { key: string; from: string; to: string; label: string } {
  const today = dayBack(0);
  const k = PERIODS.find((p) => p.key === key)?.key ?? 'today';
  const label = PERIODS.find((p) => p.key === k)!.label;
  if (k === 'yesterday') return { key: k, from: dayBack(1), to: dayBack(1), label };
  if (k === 'week') return { key: k, from: dayBack(6), to: today, label };
  if (k === '4weeks') return { key: k, from: dayBack(27), to: today, label };
  if (k === 'month') return { key: k, from: `${today.slice(0, 7)}-01`, to: today, label };
  if (k === 'last') {
    const [y, m] = today.split('-').map(Number);
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const p2 = (n: number) => String(n).padStart(2, '0');
    return { key: k, from: `${py}-${p2(pm)}-01`, to: `${py}-${p2(pm)}-${p2(last)}`, label };
  }
  return { key: 'today', from: today, to: today, label };
}

