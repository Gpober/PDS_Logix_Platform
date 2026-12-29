import { google, type gmail_v1 } from 'googleapis';
import { getAuthedClient, googleStatus } from './google';

// Reading the connected Google account's mail and Drive. Read-only: nothing
// here changes, moves or deletes a message or a file.

export type Unavailable = { ok: false; reason: 'not_configured' | 'not_connected' | 'needs_reconnect' | 'error'; message: string };

async function ready(need: 'mail' | 'drive') {
  const st = await googleStatus();
  if (!st.configured) return { ok: false as const, reason: 'not_configured' as const, message: 'Google is not set up for this site yet.' };
  if (!st.connected) return { ok: false as const, reason: 'not_connected' as const, message: 'No Google account is connected. Connect one in Settings.' };
  if ((need === 'mail' && !st.canReadMail) || (need === 'drive' && !st.canReadDrive)) {
    return { ok: false as const, reason: 'needs_reconnect' as const, message: `The Google connection was made before ${need === 'mail' ? 'mailbox' : 'Drive'} access was added. Reconnect it in Settings.` };
  }
  const auth = await getAuthedClient();
  if (!auth) return { ok: false as const, reason: 'not_connected' as const, message: 'No Google account is connected. Connect one in Settings.' };
  return { ok: true as const, auth, email: st.email };
}

const fail = (e: unknown): Unavailable => ({ ok: false, reason: 'error', message: e instanceof Error ? e.message : 'Google did not answer.' });

// ---- Mail --------------------------------------------------------------------

export interface MailSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string | null;
  snippet: string;
  unread: boolean;
  hasAttachment: boolean;
}

export interface MailMessage extends MailSummary {
  to: string;
  cc: string;
  text: string;
  attachments: { name: string; type: string; size: number }[];
}

const header = (m: gmail_v1.Schema$Message, name: string) =>
  m.payload?.headers?.find((h) => (h.name ?? '').toLowerCase() === name.toLowerCase())?.value ?? '';

function summary(m: gmail_v1.Schema$Message): MailSummary {
  const parts = flatten(m.payload);
  return {
    id: m.id ?? '',
    threadId: m.threadId ?? '',
    from: header(m, 'From'),
    subject: header(m, 'Subject') || '(no subject)',
    date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : null,
    snippet: m.snippet ?? '',
    unread: (m.labelIds ?? []).includes('UNREAD'),
    hasAttachment: parts.some((p) => p.filename),
  };
}

function flatten(part?: gmail_v1.Schema$MessagePart | null): gmail_v1.Schema$MessagePart[] {
  if (!part) return [];
  return [part, ...(part.parts ?? []).flatMap(flatten)];
}

const decode = (data?: string | null) => (data ? Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : '');

/** Plain text of a message: the text part if there is one, else the HTML with tags removed. */
function bodyText(m: gmail_v1.Schema$Message): string {
  const parts = flatten(m.payload).filter((p) => !p.filename);
  const plain = parts.find((p) => p.mimeType === 'text/plain' && p.body?.data);
  if (plain) return decode(plain.body?.data).trim();
  const html = parts.find((p) => p.mimeType === 'text/html' && p.body?.data);
  if (!html) return '';
  return decode(html.body?.data)
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Recent mail, newest first. `query` uses Gmail's own search words (from:, has:attachment, newer_than:7d …). */
export async function listMail(opts: { query?: string; max?: number } = {}): Promise<{ ok: true; account: string | null; messages: MailSummary[] } | Unavailable> {
  const r = await ready('mail');
  if (!r.ok) return r;
  try {
    const gmail = google.gmail({ version: 'v1', auth: r.auth });
    const max = Math.min(Math.max(opts.max ?? 25, 1), 50);
    const list = await gmail.users.messages.list({ userId: 'me', q: opts.query?.trim() || 'in:inbox', maxResults: max });
    const ids = (list.data.messages ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
    const messages = await Promise.all(
      ids.map((id) => gmail.users.messages.get({ userId: 'me', id, format: 'metadata', metadataHeaders: ['From', 'Subject'] }).then((x) => summary(x.data))),
    );
    return { ok: true, account: r.email, messages };
  } catch (e) {
    return fail(e);
  }
}

export async function readMail(id: string): Promise<{ ok: true; message: MailMessage } | Unavailable> {
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(id)) return { ok: false, reason: 'error', message: 'That is not a message id.' };
  const r = await ready('mail');
  if (!r.ok) return r;
  try {
    const gmail = google.gmail({ version: 'v1', auth: r.auth });
    const m = (await gmail.users.messages.get({ userId: 'me', id, format: 'full' })).data;
    return {
      ok: true,
      message: {
        ...summary(m),
        to: header(m, 'To'),
        cc: header(m, 'Cc'),
        text: bodyText(m).slice(0, 20000),
        attachments: flatten(m.payload).filter((p) => p.filename).map((p) => ({ name: p.filename ?? 'file', type: p.mimeType ?? '', size: p.body?.size ?? 0 })),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

// ---- Drive -------------------------------------------------------------------

export interface DriveItem {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  type: string;
  modified: string | null;
  size: number | null;
  owner: string | null;
  link: string | null;
}

const FOLDER = 'application/vnd.google-apps.folder';
const friendly = (mime: string) =>
  ({
    [FOLDER]: 'Folder',
    'application/vnd.google-apps.spreadsheet': 'Google Sheet',
    'application/vnd.google-apps.document': 'Google Doc',
    'application/vnd.google-apps.presentation': 'Google Slides',
    'application/pdf': 'PDF',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
    'text/csv': 'CSV',
  } as Record<string, string>)[mime] ?? (mime.startsWith('image/') ? 'Image' : mime.startsWith('video/') ? 'Video' : 'File');

/** Files in a folder, or matching a search. With neither, the top of My Drive. */
export async function listDrive(opts: { folder?: string; search?: string; max?: number } = {}): Promise<
  { ok: true; account: string | null; folder: { id: string; name: string; parent: string | null } | null; items: DriveItem[] } | Unavailable
> {
  const r = await ready('drive');
  if (!r.ok) return r;
  if (opts.folder && !/^[a-zA-Z0-9_-]{6,80}$/.test(opts.folder)) return { ok: false, reason: 'error', message: 'That is not a folder id.' };
  try {
    const drive = google.drive({ version: 'v3', auth: r.auth });
    const search = opts.search?.trim().replace(/['\\]/g, ' ');
    const q = search
      ? `(name contains '${search}' or fullText contains '${search}') and trashed = false`
      : `'${opts.folder ?? 'root'}' in parents and trashed = false`;
    const res = await drive.files.list({
      q,
      pageSize: Math.min(Math.max(opts.max ?? 100, 1), 200),
      orderBy: search ? 'modifiedTime desc' : 'folder,name',
      fields: 'files(id,name,mimeType,modifiedTime,size,owners(displayName),webViewLink)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    let folder: { id: string; name: string; parent: string | null } | null = null;
    if (!search && opts.folder) {
      const f = await drive.files.get({ fileId: opts.folder, fields: 'id,name,parents', supportsAllDrives: true });
      folder = { id: f.data.id ?? opts.folder, name: f.data.name ?? 'Folder', parent: f.data.parents?.[0] ?? null };
    }
    return {
      ok: true,
      account: r.email,
      folder,
      items: (res.data.files ?? []).map((f) => ({
        id: f.id ?? '',
        name: f.name ?? '(untitled)',
        kind: f.mimeType === FOLDER ? 'folder' : 'file',
        type: friendly(f.mimeType ?? ''),
        modified: f.modifiedTime ?? null,
        size: f.size ? Number(f.size) : null,
        owner: f.owners?.[0]?.displayName ?? null,
        link: f.webViewLink ?? null,
      })),
    };
  } catch (e) {
    return fail(e);
  }
}
