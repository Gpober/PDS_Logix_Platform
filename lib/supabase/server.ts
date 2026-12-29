import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceSupabase } from './service';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config';

type CookieToSet = { name: string; value: string; options: CookieOptions };

// The connector (/api/hq) has no signed-in user: it is authorized by its own
// secret instead. Inside runAsService, every read in the data layer uses the
// service client, so the connector sees exactly what an owner sees in the app.
// Nothing else may call this: it bypasses row-level security.
const serviceScope = new AsyncLocalStorage<true>();

export function runAsService<T>(fn: () => Promise<T>): Promise<T> {
  return serviceScope.run(true, fn);
}

// Server-side Supabase client bound to the request cookies. Runs as the
// logged-in user, so RLS is enforced here.
export async function createServerSupabase(): Promise<SupabaseClient> {
  if (serviceScope.getStore()) return createServiceSupabase();
  const cookieStore = await cookies();
  return createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — safe to ignore; middleware refreshes.
          }
        },
      },
    },
  );
}
