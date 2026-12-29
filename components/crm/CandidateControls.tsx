'use client';

import { useState, useTransition } from 'react';
import { setCandidateNotes, setCandidateStage } from '@/lib/crm/recruitingActions';
import { STAGES, STAGE_LABELS, type Stage } from '@/lib/crm/recruitingStages';

export function StageSelect({ id, stage }: { id: string; stage: Stage }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState<Stage>(stage);
  const [failed, setFailed] = useState(false);
  return (
    <span className="inline-flex flex-col items-center">
      <select
        aria-label="Stage"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as Stage;
          const before = value;
          setValue(next);
          setFailed(false);
          start(async () => {
            try {
              await setCandidateStage(id, next);
            } catch {
              setValue(before);
              setFailed(true);
            }
          });
        }}
        className="rounded-full border border-line bg-ivory px-3 py-1.5 text-xs text-ink outline-none focus:border-tulip disabled:opacity-60"
      >
        {STAGES.map((s) => (
          <option key={s} value={s}>{STAGE_LABELS[s]}</option>
        ))}
      </select>
      {failed && <span className="mt-1 text-[11px] text-[#F87171]">Not saved. Try again.</span>}
    </span>
  );
}

export function NotesBox({ id, notes }: { id: string; notes: string | null }) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(notes ?? '');
  const [value, setValue] = useState(notes ?? '');
  const [state, setState] = useState<'idle' | 'saved' | 'failed'>('idle');
  const save = () => {
    if (value === saved) return;
    start(async () => {
      try {
        await setCandidateNotes(id, value);
        setSaved(value);
        setState('saved');
      } catch {
        setState('failed');
      }
    });
  };
  return (
    <div>
      <textarea
        aria-label="Notes"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState('idle');
        }}
        onBlur={save}
        rows={2}
        placeholder="Add a note"
        className="w-full min-w-[12rem] resize-y rounded-xl border border-line bg-ivory px-3 py-2 text-xs text-ink outline-none placeholder:text-stone focus:border-tulip"
      />
      <span className="text-[11px] text-stone">
        {pending ? 'Saving' : state === 'saved' ? 'Saved' : state === 'failed' ? 'Not saved. Click out of the box to retry.' : ''}
      </span>
    </div>
  );
}
