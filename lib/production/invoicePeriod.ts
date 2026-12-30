// The billing period an invoice covers (pure, so it can be tested alone).

const pad = (n: number) => String(n).padStart(2, '0');
const year = (y: number) => (y < 100 ? 2000 + y : y);

/** Billing period from the memo ("12.1.26_12.15.26", "11/16/26-11/30/26"), else the half-month ending on the invoice date. */
export function invoicePeriod(memo: string | null, invoiceDate: string): { from: string; to: string } | null {
  const m = memo?.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})\D{1,3}(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) {
    const from = `${year(+m[3])}-${pad(+m[1])}-${pad(+m[2])}`;
    const to = `${year(+m[6])}-${pad(+m[4])}-${pad(+m[5])}`;
    if (from <= to) return { from, to };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return null;
  const y = +invoiceDate.slice(0, 4), mo = +invoiceDate.slice(5, 7), d = +invoiceDate.slice(8, 10);
  if (d <= 15) return { from: `${y}-${pad(mo)}-01`, to: `${y}-${pad(mo)}-15` };
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${y}-${pad(mo)}-16`, to: `${y}-${pad(mo)}-${pad(last)}` };
}

