// The same person is written four ways across PDS's books and production:
// "Munoz, David" on the pay entries, "dmunoz" on an invoice line, "David Munoz"
// on another and "David Munoz" in Connecteam. To tie billed to recorded to paid
// they have to be one name. Pure and offline so it can be tested alone.

const clean = (s: string) => s.toLowerCase().replace(/[^a-z, ]/g, ' ').replace(/\s+/g, ' ').trim();

function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const lastOf = (full: string) => clean(full).split(' ').slice(-1)[0] ?? '';
const firstOf = (full: string) => clean(full).split(' ')[0] ?? '';

/** "Munoz, David" -> "david munoz"; anything else is just cleaned. */
function flip(label: string): string {
  const c = clean(label);
  if (!c.includes(',')) return c;
  const [last, first] = c.split(',').map((p) => p.trim());
  return `${first} ${last}`.trim();
}

/**
 * The roster name this label is, or the label itself tidied when none fits.
 * `matched` says whether a roster name was found, so callers can show the
 * leftovers instead of hiding them.
 */
export function canonicalPerson(label: string | null | undefined, roster: string[]): { name: string; matched: boolean } {
  const raw = (label ?? '').trim();
  if (!raw) return { name: '(no name)', matched: false };
  const flipped = flip(raw).replace(/\d+$/g, '').trim();
  const tokens = flipped.split(' ').filter(Boolean);

  const exact = roster.find((r) => clean(r) === flipped);
  if (exact) return { name: exact, matched: true };

  // A username: one word, the first initial then the surname ("dmunoz", "cwilliam61", "Karevalo").
  if (tokens.length === 1 && tokens[0].length >= 4) {
    const stem = tokens[0].slice(1);
    const hit = roster.filter((r) => firstOf(r)[0] === tokens[0][0] && (lastOf(r).startsWith(stem) || stem.startsWith(lastOf(r)) || distance(lastOf(r), stem) <= 2));
    if (hit.length === 1) return { name: hit[0], matched: true };
  }

  // First and last name, spelled a little differently ("Maximus Mathew", "Chad Williams", "Kevin Arevalo").
  if (tokens.length >= 2) {
    const first = tokens[0];
    const last = tokens[tokens.length - 1];
    const hit = roster.filter((r) => {
      const rf = firstOf(r);
      const sameFirst = rf === first || rf.startsWith(first) || first.startsWith(rf);
      if (!sameFirst) return false;
      // "A, Blanca": a lone initial for a surname only has the first name to go on.
      if (last.length === 1) return true;
      return lastOf(r) === last || distance(lastOf(r), last) <= 2;
    });
    if (hit.length === 1) return { name: hit[0], matched: true };
  }

  const pretty = flipped.split(' ').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
  return { name: pretty, matched: false };
}
