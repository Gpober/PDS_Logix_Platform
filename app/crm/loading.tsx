// Shown the instant any CRM tab is clicked, while that page reads its data.
// Tabs with their own loading screen (Financials, Cash Flow, Pay) keep theirs.
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-line/60" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl border border-line bg-white" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl border border-line bg-white" />
    </div>
  );
}
