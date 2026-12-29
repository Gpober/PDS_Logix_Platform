import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';

// Connector links made on the Settings page. A link is the site's /api/hq
// address plus a long random key. Only the SHA-256 of the key is stored, so a
// database leak does not hand out working links.

export interface ConnectorRow {
  id: string;
  label: string;
  token_prefix: string;
  created_by_email: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function listConnectors(): Promise<ConnectorRow[]> {
  const { data, error } = await createServiceSupabase()
    .from('mcp_connectors')
    .select('id, label, token_prefix, created_by_email, created_at, last_used_at, revoked_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ConnectorRow[];
}

export async function createConnector(label: string, by: { id: string; email: string | null }): Promise<{ token: string; row: ConnectorRow }> {
  const token = `pds_${randomBytes(32).toString('base64url')}`;
  const { data, error } = await createServiceSupabase()
    .from('mcp_connectors')
    .insert({ label, token_hash: hash(token), token_prefix: token.slice(0, 10), created_by: by.id, created_by_email: by.email })
    .select('id, label, token_prefix, created_by_email, created_at, last_used_at, revoked_at')
    .single();
  if (error) throw new Error(error.message);
  return { token, row: data as ConnectorRow };
}

export async function revokeConnector(id: string): Promise<void> {
  const { error } = await createServiceSupabase()
    .from('mcp_connectors')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .is('revoked_at', null);
  if (error) throw new Error(error.message);
}

/** True when `key` is a live connector link's key. Records the use. */
export async function connectorKeyValid(key: string | null): Promise<boolean> {
  if (!key || !key.startsWith('pds_') || key.length < 30 || !serviceConfigured()) return false;
  const want = hash(key);
  const sb = createServiceSupabase();
  const { data } = await sb.from('mcp_connectors').select('id, token_hash').eq('token_hash', want).is('revoked_at', null).maybeSingle();
  if (!data) return false;
  const a = Buffer.from(String((data as { token_hash: string }).token_hash));
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  // Best effort; a failed timestamp must not refuse a valid link.
  void sb.from('mcp_connectors').update({ last_used_at: new Date().toISOString() }).eq('id', (data as { id: string }).id).then(() => undefined, () => undefined);
  return true;
}
