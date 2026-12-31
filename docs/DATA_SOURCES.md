# Where the numbers come from (Pride Dealer Services books)

QuickBooks was retired for PDS on 2026-11-19. The I AM CFO ledger (`journal_entry_lines`, `invoices`) is the only source of truth.

- **Receivables:** read `invoices` / the `open_receivables` view only.
- **Payables:** read the ledger only (`open_payables` view, from the Accounts Payable control account). The books owe $0.00.
- **Aging:** computed at read time from `invoices.due_date` (days past due). Never from a stored snapshot table.
- **Retired, do not read or write:** `ap_aging` and `ar_aging_detail` (frozen QuickBooks exports). They are kept only under the names `ap_aging_ARCHIVED_qbo_snapshot_do_not_use` and `ar_aging_detail_ARCHIVED_qbo_snapshot_do_not_use`.
