'use client';

import { useState } from 'react';
import { exportToExcel, type ExportRow } from '@/lib/crm/exportTable';

// "Export to Excel" for any list. Give it the rows as they are; ids, internal
// references and nested objects are left out, and column names are tidied.
const SKIP = /(^id$|_id$|^external_ref$|^qbo_|_url$|^headshot|^created_by$|^updated_at$)/;
const title = (key: string) =>
  key.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bQbo\b/g, 'QuickBooks').replace(/\bVin\b/g, 'VIN');

export function tidy(rows: Record<string, unknown>[]): ExportRow[] {
  return rows.map((r) => {
    const out: ExportRow = {};
    for (const [k, v] of Object.entries(r)) {
      if (SKIP.test(k) && k !== 'linkedin_url') continue;
      if (v !== null && typeof v === 'object') continue;
      out[title(k)] = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : (v as string | number | null | undefined);
    }
    return out;
  });
}

export function ExportButton({ rows, fileName, sheet, raw }: { rows: Record<string, unknown>[]; fileName: string; sheet?: string; raw?: boolean }) {
  const [busy, setBusy] = useState(false);
  if (rows.length === 0) return null;
  return (
    <button
      onClick={async () => {
        setBusy(true);
        try {
          await exportToExcel(raw ? (rows as ExportRow[]) : tidy(rows), fileName, sheet);
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      className="no-print rounded-full border border-line px-4 py-2 text-sm text-ink transition-colors hover:border-tulip disabled:opacity-50"
    >
      {busy ? 'Preparing' : `Export Excel (${rows.length.toLocaleString('en-US')})`}
    </button>
  );
}
