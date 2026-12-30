// Shown the moment a pay date or a person is tapped, while hours are read from
// the Connecteam time clock. Without it a tap looked like it did nothing.
export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl space-y-4" aria-busy="true">
      <p role="status" className="text-center text-sm text-stone">Loading pay…</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl border border-line bg-white" />
        ))}
      </div>
      <div className="h-24 animate-pulse rounded-2xl border border-line bg-white" />
      <div className="h-24 animate-pulse rounded-2xl border border-line bg-white" />
      <div className="h-24 animate-pulse rounded-2xl border border-line bg-white" />
    </div>
  );
}
