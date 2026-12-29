import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { productionSummaryFromSource, readProduction } from '@/lib/production/source';
import { reconcileProduction, lateArrivals } from '@/lib/production/reconcile';
import { fetchFormCoverage } from '@/lib/connecteam/live';
import { iamcfoConfigured, refreshBooks } from '@/lib/integrations/iamcfo';
import { getBooksFreshness } from '@/lib/integrations/pdsbooks';
import { PLATFORM_IDS, cancelPost, createPost, getResults, listAccounts, listPosts, zernioConfigured } from '@/lib/integrations/zernio';
import { ACTION_TOOLS, ASSISTANT_TOOLS, runAssistantTool } from '@/lib/assistant/tools';
import { runAsService } from '@/lib/supabase/server';
import { executeAction } from '@/lib/assistant/executeAction';
import { connectorKeyValid } from '@/lib/crm/connectors';
import { STAGES, STAGE_LABELS } from '@/lib/crm/recruitingStages';

export const runtime = 'nodejs';
// A books re-sync re-pulls the whole ledger window and can run for minutes. At
// 60s the call would time out here while the sync carried on upstream, which
// reads as a failure that isn't one.
export const maxDuration = 300;

/**
 * PDS Logix HQ — a remote MCP server for claude.ai custom connectors,
 * exposing a read-only view of the operations CRM, plus every lookup Zordon
 * has (zordon_functions / zordon_call). Zordon in the app remains the writer.
 *
 * Auth: the connector URL carries `?key=…`, checked on every request: either
 * a link made on the Settings page (revocable, stored hashed) or the site-wide
 * MCP_CONNECTOR_SECRET. claude.ai custom connectors cannot send custom headers
 * without OAuth, so the long random token in the URL is the credential —
 * treat the full URL as a secret. Unset secret = 403 for everyone.
 */

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

function db() {
  if (!serviceConfigured()) {
    throw new Error('Connector not configured — SUPABASE_SERVICE_ROLE_KEY is missing.');
  }
  return createServiceSupabase();
}

const cap = (n: number | undefined, dflt: number, max: number) =>
  Math.min(max, Math.max(1, n ?? dflt));

async function run(fn: () => Promise<string>): Promise<{ content: { type: 'text'; text: string }[] }> {
  try {
    return text(await fn());
  } catch (e) {
    return text(`Error: ${e instanceof Error ? e.message : 'unknown'}`);
  }
}

const handler = createMcpHandler(
  (server) => {
    // ---- books ------------------------------------------------------------
    // The connector is otherwise operations-only, on the principle that the
    // books live in I AM CFO and are read there. But "these numbers look stale"
    // is a question that arrives mid-conversation here, and answering it with
    // "go and press a button in another product" is a dead end — so the
    // freshness read and the re-sync that fixes it both belong on this side.

    server.registerTool(
      'books_freshness',
      {
        description:
          "How current the books are — the latest ledger date and the total line count. READ ONLY. Use it before quoting a financial figure someone might act on, or when a number looks wrong and stale data is a likelier explanation than a real problem. If the books are behind, resync_books pulls QuickBooks again.",
        inputSchema: z.object({}),
      },
      async () =>
        run(async () => {
          const res = await getBooksFreshness();
          if (res.status === 'not_configured') {
            return JSON.stringify({ configured: false, message: 'The books connection (I AM CFO) is not configured.' });
          }
          if (res.status === 'error') return JSON.stringify({ error: res.message });
          return JSON.stringify({ books_as_of: res.data.asOf, ledger_lines: res.data.lineCount });
        }),
    );

    server.registerTool(
      'resync_books',
      {
        description:
          "Re-pull QuickBooks into the books — journal lines, A/R and A/P aging, payment applications — so every financial report reflects what QBO holds right now. Nothing in QuickBooks is modified: this only pulls, never pushes. It can run for a minute or two on a busy ledger and it changes what every subsequent number says, so check books_freshness first and don't re-sync books that are already current. CHANGES DATA — call with confirm:true only after telling the user what it will do.",
        inputSchema: z.object({
          confirm: z
            .boolean()
            .optional()
            .describe('Required to actually re-sync. Omit to see what this would do.'),
        }),
      },
      async ({ confirm }) =>
        run(async () => {
          if (confirm !== true) {
            return JSON.stringify({
              wouldRun: 'resync_books',
              wrote: false,
              message:
                'This re-pulls QuickBooks into the books and can take a minute or two. Tell the user, then call again with confirm: true.',
            });
          }
          if (!iamcfoConfigured()) {
            return JSON.stringify({ configured: false, message: 'The books connection (I AM CFO) is not configured.' });
          }
          const res = await refreshBooks();
          if (res.status !== 'ok') {
            return JSON.stringify({ synced: false, error: res.status === 'error' ? res.message : 'not configured' });
          }
          return JSON.stringify({ synced: true, syncedLines: res.data?.syncedLines ?? null });
        }),
    );

    server.registerTool(
      'ops_snapshot',
      {
        description:
          "Counts across the PDS Logix operations CRM: clients, jobs by status, staff, assets, and leads. Start here for 'how is the business doing'.",
        inputSchema: z.object({}),
      },
      async () =>
        run(async () => {
          const supabase = db();
          const out: Record<string, unknown> = {};
          for (const table of ['clients', 'staff', 'assets', 'leads']) {
            const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
            out[table] = error ? `error: ${error.message}` : (count ?? 0);
          }
          const { data: jobs, error: jobsError } = await supabase.from('jobs').select('status');
          if (jobsError) {
            out.jobs = `error: ${jobsError.message}`;
          } else {
            const byStatus: Record<string, number> = {};
            for (const row of jobs ?? []) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
            out.jobsByStatus = byStatus;
          }
          return JSON.stringify(out);
        }),
    );

    server.registerTool(
      'list_jobs',
      {
        description: 'Service jobs, optionally filtered by status.',
        inputSchema: z.object({
          status: z
            .enum(['requested', 'scheduled', 'in_progress', 'completed', 'invoiced'])
            .optional(),
          limit: z.number().optional().describe('Max rows, default 25, cap 100'),
        }),
      },
      async (args) =>
        run(async () => {
          let query = db().from('jobs').select('*').limit(cap(args.limit, 25, 100));
          if (args.status) query = query.eq('status', args.status);
          const { data, error } = await query;
          if (error) return `Error: ${error.message}`;
          return data?.length ? JSON.stringify(data) : 'No jobs match.';
        }),
    );

    server.registerTool(
      'list_clients',
      {
        description: 'Dealers, fleets, and insurers. Optionally filter by name.',
        inputSchema: z.object({
          name: z.string().optional().describe('Name filter, partial ok'),
          limit: z.number().optional().describe('Max rows, default 25, cap 100'),
        }),
      },
      async (args) =>
        run(async () => {
          let query = db().from('clients').select('*').limit(cap(args.limit, 25, 100));
          if (args.name) query = query.ilike('name', `%${args.name}%`);
          const { data, error } = await query;
          if (error) return `Error: ${error.message}`;
          return data?.length ? JSON.stringify(data) : 'No clients match.';
        }),
    );

    server.registerTool(
      'list_leads',
      {
        description: 'The inbound lead pipeline.',
        inputSchema: z.object({
          limit: z.number().optional().describe('Max rows, default 25, cap 100'),
        }),
      },
      async (args) =>
        run(async () => {
          const { data, error } = await db().from('leads').select('*').limit(cap(args.limit, 25, 100));
          if (error) return `Error: ${error.message}`;
          return data?.length ? JSON.stringify(data) : 'No leads.';
        }),
    );

    server.registerTool(
      'list_staff',
      {
        description: 'Technicians and inspectors.',
        inputSchema: z.object({}),
      },
      async () =>
        run(async () => {
          const { data, error } = await db().from('staff').select('*').limit(100);
          if (error) return `Error: ${error.message}`;
          return data?.length ? JSON.stringify(data) : 'No staff.';
        }),
    );

    // ---- Production ---------------------------------------------------------
    // These read Connecteam LIVE for recent windows and fall back to the synced
    // copy only when live is unavailable or the window is older than the live
    // cutoff. Every response carries `source`, so an answer built on these
    // numbers can always say where they came from — and `production_reconcile`
    // exists to prove the two sides agree rather than assume it.

    server.registerTool(
      'production_report',
      {
        description:
          "Units serviced (condition reports and photo sets) for a date range, with breakdowns by location, service type, person, month and day. Reads Connecteam LIVE for recent windows and the synced copy for older ones — check the `source` field and repeat it when quoting a number. Use for 'how many units did we do', 'production at Manheim Dallas', 'who's our most productive tech', or a piecework payroll count.",
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          location: z.string().optional().describe("Filter by location, e.g. 'Manheim Dallas'"),
        }),
      },
      async (args) =>
        run(async () => {
          const { summary, read } = await productionSummaryFromSource({
            from: args.from,
            to: args.to,
            location: args.location,
          });
          return JSON.stringify({
            period: { from: args.from, to: args.to },
            source: read.label,
            live: read.live,
            degraded: read.degraded,
            ...(read.reason ? { caveat: read.reason } : {}),
            total_units: summary.total_units,
            by_location: summary.locations,
            by_service_type: summary.by_service,
            by_person: summary.by_staff,
            by_month: summary.by_month,
            by_day: summary.by_day,
          });
        }),
    );

    server.registerTool(
      'production_entries',
      {
        description:
          'The individual units behind a production number — one row per vehicle serviced (entry number, date, location, person, service type, VIN, model). Use to audit a total or to split production by what was actually done. Same source rules as production_report.',
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          location: z.string().optional(),
          service_type: z.string().optional().describe("e.g. 'Condition Report' or 'Photos'"),
          staff: z.string().optional().describe('Filter by person name (substring match)'),
          limit: z.number().optional().describe('Max rows, default 100, cap 1000'),
        }),
      },
      async (args) =>
        run(async () => {
          const read = await readProduction({ from: args.from, to: args.to, location: args.location });
          const needle = (s: string | undefined) => (s ?? '').toLowerCase();
          const svc = needle(args.service_type);
          const who = needle(args.staff);
          const rows = read.rows
            .filter((r) => (!svc || (r.service_type ?? '').toLowerCase().includes(svc)))
            .filter((r) => (!who || (r.staff_name ?? '').toLowerCase().includes(who)))
            .sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));
          const limit = cap(args.limit, 100, 1000);
          return JSON.stringify({
            period: { from: args.from, to: args.to },
            source: read.label,
            live: read.live,
            degraded: read.degraded,
            matched: rows.length,
            returned: Math.min(rows.length, limit),
            entries: rows.slice(0, limit).map((r) => ({
              entry: r.external_id,
              date: r.submitted_at?.slice(0, 10) ?? null,
              worker: r.staff_name,
              location: r.location,
              service_type: r.service_type,
              vin_last6: r.vin_last6,
              model: r.model_type,
            })),
          });
        }),
    );

    server.registerTool(
      'production_reconcile',
      {
        description:
          "Congruency check: walks Connecteam live and the stored copy over the same window and names every entry that differs — present in Connecteam but not stored (undercount), stored but gone from Connecteam (a voided submission), or stored with a field that has since been edited. Run this before trusting a payroll period. Read-only; repairing a gap is a re-sync of that range.",
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          location: z.string().optional(),
        }),
      },
      async (args) =>
        run(async () => {
          const r = await reconcileProduction({ from: args.from, to: args.to, location: args.location });
          return JSON.stringify({
            window: r.window,
            congruent: r.congruent,
            live_read_complete: r.liveComplete,
            connecteam_total: r.liveTotal,
            stored_total: r.storedTotal,
            drift: r.drift,
            missing_from_stored: r.missingInStored.length,
            extra_in_stored: r.extraInStored.length,
            edited_since_sync: r.mismatched.length,
            by_location: r.byLocation.filter((l) => l.missing || l.extra || l.mismatched || l.live !== l.stored),
            samples: {
              missing_from_stored: r.missingInStored.slice(0, 15),
              extra_in_stored: r.extraInStored.slice(0, 15),
              edited_since_sync: r.mismatched.slice(0, 15),
            },
            notes: r.notes,
          });
        }),
    );

    server.registerTool(
      'production_forms',
      {
        description:
          "Which Connecteam forms count as production, and the date each started counting. A location missing from this roster contributes nothing to any production number — this is the first thing to check when a location reports zero. `active_from` is why a newly added location shows no history: it counts forward from that date only.",
        inputSchema: z.object({}),
      },
      async () =>
        run(async () => {
          const { data, error } = await db()
            .from('production_forms')
            .select('form_id, name, active_from, enabled, last_synced_at')
            .order('name');
          if (error) return `Error: ${error.message}`;
          return data?.length ? JSON.stringify(data) : 'No production forms on the roster.';
        }),
    );

    server.registerTool(
      'piecework_payroll',
      {
        description:
          "Piece counts and piece pay per worker for a period — the payroll view of production. Counts come from Connecteam LIVE when the window is recent; rates come from the staff record. A worker whose form name does not match a staff record still appears, with no rate, rather than being dropped from the run. Use for 'what do we owe for this period', a piecework payroll check, or the daily piecework report.",
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          group: z.enum(['A', 'B']).optional().describe('Payroll period A or B'),
          location: z.string().optional(),
        }),
      },
      async (args) =>
        run(async () => {
          const read = await readProduction({ from: args.from, to: args.to, location: args.location });

          const { data: staffRows, error } = await db()
            .from('staff')
            .select('id, name, payroll_group, unit_rate, hourly_rate, is_active');
          if (error) return `Error: ${error.message}`;
          type StaffRow = {
            id: string;
            name: string | null;
            payroll_group: string | null;
            unit_rate: number | null;
            hourly_rate: number | null;
            is_active: boolean | null;
          };
          const byName = new Map<string, StaffRow>();
          for (const st of (staffRows ?? []) as StaffRow[]) {
            const n = (st.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (n) byName.set(n, st);
          }

          const pieces = new Map<string, { name: string; pieces: number; locations: Set<string> }>();
          for (const r of read.rows) {
            const name = (r.staff_name ?? '').replace(/\s+/g, ' ').trim();
            const key = name.toLowerCase() || '(no name on form)';
            let bucket = pieces.get(key);
            if (!bucket) {
              bucket = { name: name || 'Unlinked (no name on form)', pieces: 0, locations: new Set() };
              pieces.set(key, bucket);
            }
            bucket.pieces += 1;
            bucket.locations.add(r.location);
          }

          const workers = [...pieces.entries()]
            .map(([key, b]) => {
              const st = byName.get(key);
              const unitRate = st?.unit_rate ?? null;
              return {
                name: b.name,
                linked: Boolean(st),
                payroll_group: st?.payroll_group ?? null,
                locations: [...b.locations].sort(),
                pieces: b.pieces,
                unit_rate: unitRate,
                hourly_rate: st?.hourly_rate ?? null,
                piece_pay: unitRate == null ? null : Math.round(b.pieces * unitRate * 100) / 100,
              };
            })
            // A group filter cannot place an unlinked worker, so they stay in the
            // list and are flagged rather than silently dropped.
            .filter((w) => !args.group || w.payroll_group === args.group || !w.linked)
            .sort((a, b) => b.pieces - a.pieces);

          const unlinked = workers.filter((w) => !w.linked);
          return JSON.stringify({
            period: { from: args.from, to: args.to },
            source: read.label,
            live: read.live,
            degraded: read.degraded,
            ...(read.reason ? { caveat: read.reason } : {}),
            group: args.group ?? 'all',
            total_pieces: workers.reduce((a, w) => a + w.pieces, 0),
            piecework_payroll_estimate: Math.round(
              workers.reduce((a, w) => a + (w.piece_pay ?? 0), 0) * 100,
            ) / 100,
            ...(unlinked.length
              ? { unlinked_warning: `${unlinked.length} worker(s) have production but no matching staff record — their pay rate is unknown.` }
              : {}),
            workers,
          });
        }),
    );

    server.registerTool(
      'production_health',
      {
        description:
          "Whether production data is currently fit to report from: how stale the stored copy is, which forms feed it, which locations have gone quiet after previously producing, and whether any entries are unlinked from staff. Call this BEFORE sending a production or payroll report — a non-empty `warnings` list means a number in that report may be a broken sync rather than a slow day, and the report should say so or wait.",
        inputSchema: z.object({
          from: z.string().optional().describe('Start date, YYYY-MM-DD (default: 7 days ago)'),
          to: z.string().optional().describe('End date, YYYY-MM-DD (default: today)'),
        }),
      },
      async (args) =>
        run(async () => {
          // Omit rather than pass null: an explicit null would override the
          // function's own defaults and select an empty window.
          const params: Record<string, string> = {};
          if (args.from) params.p_from = args.from;
          if (args.to) params.p_to = args.to;
          const { data, error } = await db().rpc('production_health', params);
          if (error) return `Error: ${error.message}`;
          return JSON.stringify(data);
        }),
    );

    server.registerTool(
      'production_late_arrivals',
      {
        description:
          "What a LIVE Connecteam read catches that the nightly copy has not got yet — units logged after the sync ran. On the copy alone those units are invisible and look exactly like a quiet afternoon, so this is the number that shows a live read is earning its keep. Also reports units the copy still holds that Connecteam no longer has (voided since the sync). Use it to answer 'are we still capturing late entries'.",
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          location: z.string().optional(),
        }),
      },
      async (args) =>
        run(async () => {
          const l = await lateArrivals({ from: args.from, to: args.to, location: args.location, sampleLimit: 50 });
          return JSON.stringify({
            window: l.window,
            connecteam_now: l.live,
            nightly_copy: l.stored,
            logged_after_last_sync: l.capturedLive,
            voided_since_last_sync: l.goneFromConnecteam,
            reliable: l.reliable,
            ...(l.reason ? { caveat: `${l.reason} — treat logged_after_last_sync as a floor, not a total.` } : {}),
            sample: l.entries.slice(0, 20),
          });
        }),
    );

    server.registerTool(
      'connecteam_forms',
      {
        description:
          "EVERY form Connecteam holds, read LIVE, next to the roster that decides which of them feed a production report. This is the only way to settle 'is that location idle, or is nothing reading it?' — a form nobody syncs and a location doing no work look identical in the stored data. Set count:true to also walk each form's submissions in the window (slower, but it proves whether a form has work nobody is counting). Also flags roster entries Connecteam no longer returns.",
        inputSchema: z.object({
          from: z.string().describe('Start date, YYYY-MM-DD'),
          to: z.string().describe('End date, YYYY-MM-DD (inclusive)'),
          count: z.boolean().optional().describe('Count submissions per form (slower). Default false.'),
        }),
      },
      async (args) =>
        run(async () => {
          const c = await fetchFormCoverage({
            from: args.from,
            to: args.to,
            countSubmissions: args.count ?? false,
          });
          const feeding = c.forms.filter((f) => f.onRoster);
          const notFeeding = c.forms.filter((f) => !f.onRoster);
          return JSON.stringify({
            window: c.window,
            read_in_seconds: Math.round(c.fetchedMs / 100) / 10,
            complete: c.complete,
            connecteam_forms_total: c.forms.length,
            feeding_reports: feeding.length,
            not_feeding_reports: notFeeding.length,
            forms: c.forms.map((f) => ({
              id: f.id,
              name: f.name,
              feeds_reports: f.onRoster,
              counts_from: f.activeFrom,
              submissions_in_window: f.submissions,
              ...(f.truncated ? { caveat: 'walk truncated — count is a floor' } : {}),
              ...(f.error ? { error: f.error } : {}),
            })),
            ...(c.rosterOrphans.length ? { roster_forms_connecteam_no_longer_returns: c.rosterOrphans } : {}),
            ...(c.errors.length ? { errors: c.errors } : {}),
          });
        }),
    );

    // ---- social media -----------------------------------------------------

    server.registerTool(
      'social_overview',
      {
        description:
          "PDS's social media at a glance: which accounts are connected, the most recent and scheduled posts, and results (reach, engagements, engagement rate) by platform for the last N days. Includes post ids for what is scheduled. To add or remove a post use social_schedule_post / social_cancel_post (each previews first). Connecting an account is done by a person at /crm/social. Small numbers are not a pattern; say so when a platform has only a few posts.",
        inputSchema: z.object({ days: z.number().int().min(7).max(90).optional().describe('How far back to look for results. Default 30.') }),
      },
      async ({ days }) =>
        run(async () => {
          if (!zernioConfigured()) {
            return JSON.stringify({ configured: false, message: 'Social media is not switched on: ZERNIO_API_KEY is not set for this site.' });
          }
          const [accounts, posts, results] = await Promise.all([listAccounts(), listPosts(100), getResults(days ?? 30)]);
          return JSON.stringify({ configured: true, accounts, recent_and_scheduled_posts: posts, results });
        }),
    );

    // Posting from the connector. There is no Confirm button on this side, so
    // each of these works in two calls: the first returns exactly what would
    // happen and does nothing; the second, with confirmed: true, does it. The
    // person must have seen the wording and said yes between the two.

    server.registerTool(
      'social_schedule_post',
      {
        description:
          "Schedule (or publish now) a post on PDS's connected social accounts. TWO STEPS: call it first WITHOUT confirmed to get a preview; show the person the exact text, the accounts and the time, and get their clear yes; then call again with the same inputs and confirmed: true. Never set confirmed: true on your own. Call social_overview first to see connected accounts and what is already scheduled. Posts are public once out: keep them factual, with no invented customer quotes, numbers or guarantees. `at` is Dallas time, 'YYYY-MM-DDTHH:mm'.",
        inputSchema: z.object({
          content: z.string().min(1).max(3000).describe('The post text, exactly as it will appear.'),
          platforms: z.array(z.string()).min(1).describe("Accounts to post to, e.g. ['facebook','instagram','linkedin']."),
          mode: z.enum(['schedule', 'now']).optional().describe("'schedule' (default) or 'now'."),
          at: z.string().optional().describe("When to publish, Dallas time, 'YYYY-MM-DDTHH:mm'. Required for a schedule."),
          media_urls: z.array(z.string().url()).max(10).optional().describe('Optional https links to images or a video.'),
          confirmed: z.boolean().optional().describe('Set true only after the person has seen the preview and said yes.'),
        }),
      },
      async ({ content, platforms, mode, at, media_urls, confirmed }) =>
        run(async () => {
          if (!zernioConfigured()) return JSON.stringify({ configured: false, message: 'Social media is not switched on: ZERNIO_API_KEY is not set for this site.' });
          const picked = Array.from(new Set(platforms.filter((p) => PLATFORM_IDS.includes(p))));
          if (!picked.length) return JSON.stringify({ error: `None of those are platforms this site posts to. Choose from: ${PLATFORM_IDS.join(', ')}.` });
          const how = mode === 'now' ? 'now' : 'schedule';
          if (how === 'schedule' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at ?? '')) {
            return JSON.stringify({ error: "A schedule needs `at` as 'YYYY-MM-DDTHH:mm' (Dallas time)." });
          }
          const when = how === 'now' ? 'now' : `${(at ?? '').slice(0, 16).replace('T', ' at ')} Dallas time`;
          if (confirmed !== true) {
            const accounts = await listAccounts();
            const missing = picked.filter((p) => !accounts.some((a) => a.platform === p && a.active));
            return JSON.stringify({
              preview: true,
              nothing_posted: true,
              would_publish: when,
              on: picked,
              not_connected: missing,
              text: content,
              media: media_urls ?? [],
              next: missing.length
                ? `These accounts are not connected: ${missing.join(', ')}. Connect them at /crm/social or drop them, then preview again.`
                : 'Show the person this exact text, the accounts and the time. If they say yes, call again with the same inputs and confirmed: true.',
            });
          }
          const result = await createPost({ content: content.trim(), platforms: picked, mode: how, at: how === 'schedule' ? (at ?? '').slice(0, 16) : undefined, timezone: 'America/Chicago', mediaUrls: (media_urls ?? []).filter((u) => u.startsWith('https://')) });
          return JSON.stringify({ done: true, publishes: when, ...result });
        }),
    );

    server.registerTool(
      'social_cancel_post',
      {
        description:
          'Cancel a post that is scheduled and has not gone out. TWO STEPS like social_schedule_post: call without confirmed to see which post it is, tell the person, and only after their yes call again with confirmed: true. Get the id from social_overview. A published post cannot be cancelled here.',
        inputSchema: z.object({
          id: z.string().describe('The post id from social_overview.'),
          confirmed: z.boolean().optional().describe('Set true only after the person has said yes to cancelling this post.'),
        }),
      },
      async ({ id, confirmed }) =>
        run(async () => {
          if (!zernioConfigured()) return JSON.stringify({ configured: false, message: 'Social media is not switched on: ZERNIO_API_KEY is not set for this site.' });
          if (confirmed !== true) {
            const post = (await listPosts(100)).find((p) => p.id === id);
            if (!post) return JSON.stringify({ error: 'No post with that id is on the calendar.' });
            return JSON.stringify({ preview: true, nothing_cancelled: true, post, next: 'Tell the person which post this is. If they say yes, call again with confirmed: true.' });
          }
          return JSON.stringify(await cancelPost(id));
        }),
    );

    // ---- everything Zordon can look up -------------------------------------
    // One pair of tools instead of fifty: zordon_functions lists what Zordon in
    // the app can do, zordon_call runs one. The connector therefore keeps pace
    // with Zordon automatically: a lookup added there is available here on the
    // same deploy. Lookups run; tools that change a record (create, import,
    // invoice, delete, re-sync) are listed but not run from here, because in
    // the app each of those waits for a person to press Confirm and the
    // connector has no such step.

    server.registerTool(
      'zordon_functions',
      {
        description:
          "Lists every function Zordon (the assistant inside the PDS admin site) has, with its description and inputs: clients, contacts, staff, assets, jobs, leads, production units, car-count reconciliation, the books (P&L, by client, by account, trend, receivables, payables, balance sheet, cash flow, cash forecast), payroll by pay period, the live attention check, social media, drafts, memory, reports and the specialist team. Call this first, then run one with zordon_call. Functions marked runs_here=false change records: run those with zordon_action, which previews first and acts only on a confirmed second call.",
        inputSchema: z.object({ search: z.string().optional().describe('Only functions whose name or description contains this text.') }),
      },
      async ({ search }) =>
        run(async () => {
          const q = (search ?? '').trim().toLowerCase();
          const list = ASSISTANT_TOOLS
            .filter((t) => !q || t.name.includes(q) || (t.description ?? '').toLowerCase().includes(q))
            .map((t) => ({
              name: t.name,
              runs_here: !ACTION_TOOLS.includes(t.name),
              description: t.description,
              input_schema: t.input_schema,
            }));
          return JSON.stringify({ count: list.length, functions: list });
        }),
    );

    server.registerTool(
      'zordon_call',
      {
        description:
          "Runs one of Zordon's functions by name with its arguments and returns the result. Get names and inputs from zordon_functions. Every figure comes from live PDS data (the operations database, Connecteam, and the QuickBooks ledger). Functions that change a record are refused here: use zordon_action for those.",
        inputSchema: z.object({
          name: z.string().describe('Function name, exactly as zordon_functions lists it.'),
          arguments: z.record(z.string(), z.unknown()).optional().describe('The function\'s inputs. Omit for functions that take none.'),
        }),
      },
      async ({ name, arguments: args }) =>
        run(async () => {
          if (!ASSISTANT_TOOLS.some((t) => t.name === name)) {
            return JSON.stringify({ error: `No function named "${name}". Call zordon_functions for the list.` });
          }
          if (ACTION_TOOLS.includes(name)) {
            return JSON.stringify({
              refused: true,
              message: `"${name}" changes a record, so it does not run through zordon_call. Use zordon_action: call it once to preview, show the person exactly what will change, and call it again with confirmed: true only after they say yes.`,
            });
          }
          db(); // fail with a clear message if the connector has no database key
          return runAsService(() => runAssistantTool(name, args ?? {}));
        }),
    );

    // ---- changes, with a preview first --------------------------------------
    // The same actions Zordon proposes in the app (create a client, contact,
    // asset or job; update or invoice a job; create an invoice or a bill; fix
    // or delete invoices; import contacts, team or hours; re-sync the books;
    // schedule or cancel a social post). In the app a person presses Confirm.
    // Here the confirmation is the second call.
    const FILE_ONLY = ['import_car_count']; // needs a file attached in the app

    server.registerTool(
      'zordon_action',
      {
        description:
          "Carry out one of Zordon's record-changing actions: create_client, create_contact, create_asset, create_job, update_job, invoice_job, create_invoice, create_bill, update_invoice, delete_invoices, import_contacts, import_staff, import_time, resync_books, schedule_social_post, cancel_social_post, send_email. Get each one's inputs from zordon_functions. TWO STEPS, every time: call WITHOUT confirmed to get a preview (nothing changes); show the person exactly what will be created, changed, posted or deleted, including names, amounts and dates; then call again with the same inputs and confirmed: true only after their clear yes. Never set confirmed: true on your own, and never reuse a yes for a different action. Invoices and bills are saved in QuickBooks; deleting invoices is permanent; a social post is public once out.",
        inputSchema: z.object({
          name: z.string().describe('Action name from the list above.'),
          arguments: z.record(z.string(), z.unknown()).optional().describe("The action's inputs, as zordon_functions describes them."),
          confirmed: z.boolean().optional().describe('Set true only after the person has seen the preview and said yes to this exact action.'),
        }),
      },
      async ({ name, arguments: args, confirmed }) =>
        run(async () => {
          if (!ACTION_TOOLS.includes(name)) {
            return JSON.stringify({ error: `"${name}" is not an action. Lookups go through zordon_call; call zordon_functions for the list.` });
          }
          if (FILE_ONLY.includes(name)) {
            return JSON.stringify({ refused: true, message: `"${name}" needs the file attached to Zordon inside the PDS admin site (/crm/assistant or /crm/recon). It cannot run from the connector.` });
          }
          const input = (args ?? {}) as Record<string, unknown>;
          for (const [tool, field] of [['import_contacts', 'contacts'], ['import_staff', 'staff'], ['import_time', 'entries']] as const) {
            if (name === tool && !(Array.isArray(input[field]) && (input[field] as unknown[]).length > 0)) {
              return JSON.stringify({ error: `${tool} needs the rows passed in \`${field}\`. A file attached in the app is not visible from the connector.` });
            }
          }
          if (confirmed !== true) {
            return JSON.stringify({
              preview: true,
              nothing_changed: true,
              action: name,
              would_use: input,
              next: 'Show the person exactly what this will do, with the names, amounts and dates above. If they say yes, call again with the same inputs and confirmed: true.',
            });
          }
          db();
          const res = await runAsService(() => executeAction(name, input));
          return JSON.stringify(await res.json());
        }),
    );

    // ---- recruiting ---------------------------------------------------------
    // Internal tracking only: a stage and notes on a candidate. Nothing here
    // contacts anyone.

    server.registerTool(
      'recruiting_update',
      {
        description:
          "Update the hiring pipeline: move a candidate to a stage (new, contacted, replied, interview, offer, hired, passed), replace the team's notes on them, or add a new candidate. Find people with zordon_call name='recruiting'. This only updates PDS's own tracking; it never contacts a candidate. Say what you changed afterwards.",
        inputSchema: z.object({
          candidate: z.string().optional().describe('Name (or part of it) of an existing candidate to update.'),
          stage: z.enum(STAGES).optional().describe('New stage.'),
          notes: z.string().max(4000).optional().describe("New notes; replaces the team's existing notes for this candidate."),
          add: z
            .object({
              name: z.string().min(1).max(200),
              title: z.string().max(200).optional(),
              employer: z.string().max(200).optional(),
              city: z.string().max(120).optional(),
              email: z.string().max(200).optional(),
              phone: z.string().max(60).optional(),
              linkedin_url: z.string().url().optional(),
              role_sought: z.string().max(200).optional(),
            })
            .optional()
            .describe('A new candidate to add (use instead of candidate).'),
        }),
      },
      async ({ candidate, stage, notes, add }) =>
        run(async () => {
          const sb = db();
          if (add) {
            const { data, error } = await sb.from('recruiting_candidates').insert({ ...add, stage: stage ?? 'new', notes: notes ?? null }).select('id, name, stage').single();
            if (error) throw new Error(error.message);
            return JSON.stringify({ added: data });
          }
          if (!candidate?.trim()) return JSON.stringify({ error: 'Name the candidate to update, or pass `add` for a new one.' });
          if (!stage && notes === undefined) return JSON.stringify({ error: 'Nothing to change: pass a stage, notes, or both.' });
          const { data: found, error: findError } = await sb.from('recruiting_candidates').select('id, name, employer, stage').ilike('name', `%${candidate.trim().replace(/[%_]/g, '')}%`).limit(6);
          if (findError) throw new Error(findError.message);
          if (!found?.length) return JSON.stringify({ error: `No candidate matches "${candidate}".` });
          if (found.length > 1) return JSON.stringify({ error: 'More than one candidate matches. Use the full name.', matches: found.map((f) => `${f.name} (${f.employer ?? 'no employer'})`) });
          const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
          if (stage) {
            patch.stage = stage;
            if (stage === 'contacted') patch.last_contact_on = new Date().toISOString().slice(0, 10);
          }
          if (notes !== undefined) patch.notes = notes.trim() || null;
          const { error } = await sb.from('recruiting_candidates').update(patch).eq('id', found[0].id);
          if (error) throw new Error(error.message);
          return JSON.stringify({ updated: found[0].name, was: STAGE_LABELS[found[0].stage as keyof typeof STAGE_LABELS], now: stage ? STAGE_LABELS[stage] : undefined, notes_replaced: notes !== undefined });
        }),
    );
  },
  {
    serverInfo: { name: 'pds-logix-hq', version: '1.2.0' },
  },
);

async function authorized(request: Request): Promise<boolean> {
  const key = new URL(request.url).searchParams.get('key');
  if (!key) return false;
  // The site-wide secret from the environment, if one is set.
  const secret = process.env.MCP_CONNECTOR_SECRET;
  if (secret && key === secret) return true;
  // Or a link made on the Settings page, which can be revoked on its own.
  return connectorKeyValid(key);
}

const guarded = async (request: Request) =>
  (await authorized(request))
    ? handler(request)
    : new Response(JSON.stringify({ error: 'forbidden' }), {
        // 403, not 401: a 401 tells MCP clients to attempt an OAuth sign-in
        // flow this server does not have. A bad key should fail flat.
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });

export { guarded as GET, guarded as POST, guarded as DELETE };
