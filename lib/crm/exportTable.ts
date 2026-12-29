'use client';

// One way to export any on-screen table to Excel, used across the CRM.
// The xlsx library is loaded only when someone clicks Export.
export type ExportRow = Record<string, string | number | null | undefined>;

export async function exportToExcel(rows: ExportRow[], fileName: string, sheetName = 'Export'): Promise<void> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows);
  const headers = rows.length ? Object.keys(rows[0]) : [];
  ws['!cols'] = headers.map((h) => ({
    wch: Math.min(60, Math.max(h.length, ...rows.slice(0, 200).map((r) => String(r[h] ?? '').length)) + 2),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${fileName} ${stamp}.xlsx`);
}
