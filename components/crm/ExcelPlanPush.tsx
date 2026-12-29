'use client';
import { useState } from 'react';

export function ExcelPlanPush() {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle');
  async function go() {
    setState('busy');
    try {
      const r = await fetch('/api/cashflow-sheet/push-plan', { method: 'POST' });
      const j = (await r.json()) as { ok?: boolean; error?: string };
      setState(j.ok ? 'done' : j.error ?? 'Failed.');
    } catch {
      setState('Failed.');
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button onClick={go} disabled={state === 'busy'} className="rounded-full border border-line px-3 py-1.5 text-xs text-ink hover:border-tulip/60 disabled:opacity-50">
        {state === 'busy' ? 'Copying…' : 'Copy platform forecast to the sheet'}
      </button>
      {state === 'done' && <span className="text-xs text-stone">Copied to the “Platform Forecast” tab.</span>}
      {state !== 'idle' && state !== 'busy' && state !== 'done' && <span className="text-xs text-[#B91C1C]">{state}</span>}
    </span>
  );
}
