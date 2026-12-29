// Shown the moment a Financials tab is clicked, while the books are read.
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl border border-line bg-white" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-line bg-white" />
      <div className="h-40 animate-pulse rounded-2xl border border-line bg-white" />
    </div>
  );
}
