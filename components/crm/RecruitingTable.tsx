'use client';

import { useMemo, useState, useTransition } from 'react';
import type { Candidate } from '@/lib/crm/recruiting';
import { STAGES, STAGE_LABELS, type Stage } from '@/lib/crm/recruitingStages';
import { setCandidatesStage } from '@/lib/crm/recruitingActions';
import { exportToExcel } from '@/lib/crm/exportTable';
import { NotesBox, StageSelect } from './CandidateControls';

// The recruiting list, built to work like the candidates screen in AA
// Recruiting: search as you type, filter, sort from a menu or by clicking a
// column, tick rows, then change stage or export the ticked rows.

type SortKey = 'fit' | 'name' | 'employer' | 'city' | 'stage' | 'since' | 'updated';
type Dir = 'asc' | 'desc';

const SORTS: { value: `${SortKey}:${Dir}`; label: string }[] = [
  { value: 'fit:asc', label: 'Best fit first' },
  { value: 'name:asc', label: 'Name A to Z' },
  { value: 'name:desc', label: 'Name Z to A' },
  { value: 'employer:asc', label: 'Employer A to Z' },
  { value: 'city:asc', label: 'City A to Z' },
  { value: 'stage:asc', label: 'Stage, earliest first' },
  { value: 'stage:desc', label: 'Stage, furthest first' },
  { value: 'since:asc', label: 'Longest in role first' },
  { value: 'updated:desc', label: 'Recently updated' },
];

const FIT_NOTE: Record<string, string> = { A: 'Closest match', B: 'Related experience', C: 'Adjacent experience' };
const PAGE = 25;

function compare(a: Candidate, b: Candidate, key: SortKey): number {
  const text = (x: string | null) => (x ?? '').toLowerCase();
  switch (key) {
    case 'fit': return text(a.fit || 'Z').localeCompare(text(b.fit || 'Z')) || text(a.name).localeCompare(text(b.name));
    case 'name': return text(a.name).localeCompare(text(b.name));
    case 'employer': return text(a.employer).localeCompare(text(b.employer));
    case 'city': return text(a.city).localeCompare(text(b.city));
    case 'stage': return STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage);
    case 'since': return Number(a.in_role_since || 9999) - Number(b.in_role_since || 9999);
    case 'updated': return a.updated_at.localeCompare(b.updated_at);
  }
}

export function RecruitingTable({ rows }: { rows: Candidate[] }) {
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [fit, setFit] = useState('');
  const [avail, setAvail] = useState(false);
  const [sort, setSort] = useState<SortKey>('fit');
  const [dir, setDir] = useState<Dir>('asc');
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [bulkStage, setBulkStage] = useState<Stage>('contacted');
  const [pending, start] = useTransition();
  const [message, setMessage] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (stage && r.stage !== stage) return false;
      if (fit && r.fit !== fit) return false;
      if (avail && !r.looks_available) return false;
      if (!q) return true;
      return [r.name, r.title, r.employer, r.city, r.email, r.background, r.notes, r.source_note]
        .some((v) => (v ?? '').toLowerCase().includes(q));
    });
    list.sort((a, b) => compare(a, b, sort) * (dir === 'asc' ? 1 : -1));
    return list;
  }, [rows, search, stage, fit, avail, sort, dir]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE, current * PAGE + PAGE);
  const allVisiblePicked = visible.length > 0 && visible.every((r) => picked.has(r.id));
  const allFilteredPicked = filtered.length > 0 && filtered.every((r) => picked.has(r.id));
  const reset = () => setPage(0);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleVisible = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      visible.forEach((r) => (allVisiblePicked ? next.delete(r.id) : next.add(r.id)));
      return next;
    });

  const sortBy = (key: SortKey) => {
    if (sort === key) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(key);
      setDir('asc');
    }
    reset();
  };
  const arrow = (key: SortKey) => (sort !== key ? '↕' : dir === 'asc' ? '↑' : '↓');

  const exportRows = async () => {
    const source = picked.size > 0 ? filtered.filter((r) => picked.has(r.id)) : filtered;
    await exportToExcel(
      source.map((r) => ({
        Name: r.name,
        Fit: r.fit,
        Stage: STAGE_LABELS[r.stage],
        Title: r.title,
        Employer: r.employer,
        Background: r.background,
        City: r.city,
        'In role since': r.in_role_since,
        Email: r.email,
        'Email status': r.email_status,
        Phone: r.phone,
        LinkedIn: r.linkedin_url,
        'Looks available': r.looks_available,
        'Screening note': r.source_note,
        'Our notes': r.notes,
        'Last contacted': r.last_contact_on,
        'Hiring for': r.role_sought,
      })),
      'PDS recruiting candidates',
      'Candidates',
    );
  };

  const applyBulk = () => {
    const ids = [...picked];
    setMessage('');
    start(async () => {
      try {
        await setCandidatesStage(ids, bulkStage);
        setMessage(`${ids.length} moved to ${STAGE_LABELS[bulkStage]}.`);
        setPicked(new Set());
      } catch {
        setMessage('That didn’t save. Try again.');
      }
    });
  };

  const control = 'rounded-xl border border-line bg-ivory px-3 py-2.5 text-sm text-ink outline-none focus:border-tulip';
  const th = 'cursor-pointer select-none whitespace-nowrap px-4 py-3 text-center text-xs font-medium text-stone hover:text-ink';

  return (
    <div>
      {/* Stage counts double as one-tap filters */}
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {([['', `All · ${rows.length}`]] as [Stage | '', string][])
          .concat(STAGES.map((s) => [s, `${STAGE_LABELS[s]} · ${rows.filter((r) => r.stage === s).length}`]))
          .map(([value, label]) => (
            <button
              key={value || 'all'}
              onClick={() => { setStage(value); reset(); }}
              className={
                'rounded-full px-3 py-1.5 text-sm transition-colors ' +
                (stage === value ? 'bg-tulip text-[#08131A]' : 'border border-line text-stone hover:border-tulip hover:text-ink')
              }
            >
              {label}
            </button>
          ))}
      </div>

      {/* Search, filters, sort, export */}
      <div className="panel mb-4 flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); reset(); }}
          placeholder="Search by name, title, employer, city, email or notes"
          className={control + ' min-w-0 flex-1'}
        />
        <select aria-label="Fit" value={fit} onChange={(e) => { setFit(e.target.value); reset(); }} className={control}>
          <option value="">Any fit</option>
          {(['A', 'B', 'C'] as const).map((f) => <option key={f} value={f}>{f} · {FIT_NOTE[f]}</option>)}
        </select>
        <select
          aria-label="Sort"
          value={`${sort}:${dir}`}
          onChange={(e) => { const [k, d] = e.target.value.split(':') as [SortKey, Dir]; setSort(k); setDir(d); reset(); }}
          className={control}
        >
          {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          {!SORTS.some((s) => s.value === `${sort}:${dir}`) && <option value={`${sort}:${dir}`}>Custom (column)</option>}
        </select>
        <label className="flex items-center justify-center gap-2 whitespace-nowrap text-sm text-stone">
          <input type="checkbox" checked={avail} onChange={(e) => { setAvail(e.target.checked); reset(); }} className="h-4 w-4 accent-[#16B4E8]" />
          May be available
        </label>
        <button onClick={exportRows} className="whitespace-nowrap rounded-full border border-line px-4 py-2.5 text-sm text-ink transition-colors hover:border-tulip">
          {picked.size > 0 ? `Export Excel (${picked.size})` : `Export Excel (${filtered.length})`}
        </button>
      </div>

      {/* Bulk bar */}
      {picked.size > 0 && (
        <div className="mb-4 flex flex-col items-center justify-center gap-3 rounded-2xl border border-tulip/50 bg-tulip/[0.07] px-4 py-3 text-sm sm:flex-row">
          <span className="text-ink">{picked.size} selected</span>
          {!allFilteredPicked && filtered.length > visible.length && (
            <button onClick={() => setPicked(new Set(filtered.map((r) => r.id)))} className="text-tulip hover:underline">
              Select all {filtered.length} that match
            </button>
          )}
          <span className="flex items-center gap-2">
            <span className="text-stone">Move to</span>
            <select aria-label="Stage for selected" value={bulkStage} onChange={(e) => setBulkStage(e.target.value as Stage)} className="rounded-full border border-line bg-ivory px-3 py-1.5 text-sm text-ink outline-none">
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
            </select>
            <button onClick={applyBulk} disabled={pending} className="rounded-full bg-tulip px-4 py-1.5 text-sm font-semibold text-[#08131A] disabled:opacity-50">
              {pending ? 'Saving' : 'Apply'}
            </button>
          </span>
          <button onClick={() => setPicked(new Set())} className="text-stone hover:text-ink">Clear</button>
        </div>
      )}
      {message && <p className="mb-4 text-center text-sm text-stone">{message}</p>}

      {filtered.length === 0 ? (
        <div className="panel p-10 text-center text-sm text-stone">
          {rows.length === 0 ? 'No candidates yet. Add the first one below.' : 'No candidates match. Clear the search or filters.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="stack-table w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className="px-4 py-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={allVisiblePicked} onChange={toggleVisible} className="h-4 w-4 accent-[#16B4E8]" />
                </th>
                <th className={th} onClick={() => sortBy('name')}>Candidate {arrow('name')}</th>
                <th className={th} onClick={() => sortBy('fit')}>Fit {arrow('fit')}</th>
                <th className={th} onClick={() => sortBy('employer')}>Employer {arrow('employer')}</th>
                <th className={th} onClick={() => sortBy('city')}>City {arrow('city')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-center text-xs font-medium text-stone">Reach them</th>
                <th className={th} onClick={() => sortBy('stage')}>Stage {arrow('stage')}</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-stone">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((c) => (
                <tr key={c.id} className={'align-top ' + (picked.has(c.id) ? 'bg-tulip/[0.06]' : 'hover:bg-blush/30')}>
                  <td data-label="Select" className="px-4 py-3 text-center">
                    <input type="checkbox" aria-label={`Select ${c.name}`} checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-[#16B4E8]" />
                  </td>
                  <td data-primary="" className="px-4 py-3">
                    <div className="font-medium text-ink">{c.name}</div>
                    <div className="mt-0.5 text-xs text-stone">{c.title ?? '—'}</div>
                    {c.looks_available && (
                      <span className="mt-1.5 inline-block rounded-full bg-[#FBBF24]/15 px-2 py-0.5 text-[11px] text-[#FBBF24]">{c.looks_available}</span>
                    )}
                    {c.source_note && <div className="mt-1.5 max-w-xs text-xs text-stone">{c.source_note}</div>}
                  </td>
                  <td data-label="Fit" className="px-4 py-3 text-center">
                    <span className="font-display text-base text-ink">{c.fit ?? '—'}</span>
                    <div className="text-[11px] text-stone">{c.background ?? ''}</div>
                  </td>
                  <td data-label="Employer" className="px-4 py-3 text-center">
                    <div className="text-ink">{c.employer ?? '—'}</div>
                    {c.in_role_since && <div className="text-[11px] text-stone">since {c.in_role_since}</div>}
                  </td>
                  <td data-label="City" className="px-4 py-3 text-center text-ink">{c.city ?? '—'}</td>
                  <td data-label="Reach them" className="px-4 py-3 text-center">
                    {c.email ? (
                      <a href={`mailto:${c.email}`} className="block break-all text-tulip hover:underline">{c.email}</a>
                    ) : (
                      <span className="block text-stone">No email found</span>
                    )}
                    {c.email && c.email_status && <span className="block text-[11px] text-stone">{c.email_status}</span>}
                    {c.phone && <a href={`tel:${c.phone}`} className="mt-1 block text-tulip hover:underline">{c.phone}</a>}
                    {c.linkedin_url && (
                      <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="mt-1 block text-tulip hover:underline">LinkedIn profile</a>
                    )}
                  </td>
                  <td data-label="Stage" className="px-4 py-3 text-center">
                    <StageSelect key={`${c.id}:${c.stage}`} id={c.id} stage={c.stage} />
                    {c.last_contact_on && <div className="mt-1 text-[11px] text-stone">Contacted {c.last_contact_on}</div>}
                  </td>
                  <td data-label="Notes" className="px-4 py-3"><NotesBox id={c.id} notes={c.notes} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="mt-4 flex flex-col items-center justify-between gap-3 text-sm text-stone sm:flex-row">
          <span>
            Showing {current * PAGE + 1} to {Math.min(filtered.length, (current + 1) * PAGE)} of {filtered.length}
            {filtered.length !== rows.length ? ` (filtered from ${rows.length})` : ''}
          </span>
          <span className="flex items-center gap-2">
            <button disabled={current === 0} onClick={() => setPage(current - 1)} className="rounded-full border border-line px-4 py-1.5 text-ink disabled:opacity-40">Previous</button>
            <span>Page {current + 1} of {pages}</span>
            <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="rounded-full border border-line px-4 py-1.5 text-ink disabled:opacity-40">Next</button>
          </span>
        </div>
      )}
    </div>
  );
}
