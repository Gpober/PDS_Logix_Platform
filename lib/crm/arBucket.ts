/**
 * Which A/R aging bucket an invoice falls in, by days past its due date. Only
 * "current" is not past due, so everything else adds up to the past-due figure
 * the Financials page shows (the invoices with daysPastDue above zero).
 */
export function arBucket(daysPastDue: number): 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90_plus' {
  if (daysPastDue <= 0) return 'current';
  if (daysPastDue <= 30) return 'd1_30';
  if (daysPastDue <= 60) return 'd31_60';
  if (daysPastDue <= 90) return 'd61_90';
  return 'd90_plus';
}
