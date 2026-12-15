const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEFAULT_AGENT_NAME = 'My agent';
export const AGENT_NAME_MAX = 40;
export const AGENT_TOKEN_CAP = 10;

/** `12 Nov 2026`, in local time. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** `just now`, `5 min ago`, `3 h ago`, `yesterday`, `4 days ago`, then a date. */
export function relativeTime(iso: string, now: Date): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (ms < MINUTE) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h ago`;
  if (ms < 2 * DAY) return 'yesterday';
  if (ms < 30 * DAY) return `${Math.floor(ms / DAY)} days ago`;
  return `on ${shortDate(iso)}`;
}

export function lastUsedLabel(lastUsedAt: string | null, now: Date): string {
  return lastUsedAt ? `Last used ${relativeTime(lastUsedAt, now)}` : 'Never used';
}

/** Trimmed name for a new connection; blank falls back to the default. */
export function agentName(input: string): string {
  const name = input.trim();
  return name === '' ? DEFAULT_AGENT_NAME : name.slice(0, AGENT_NAME_MAX);
}

export function connectedLabel(count: number): string {
  return count === 0 ? 'Not connected' : `${count} connected`;
}

export function claudeCodeCommand(mcpUrl: string, secret: string): string {
  return `claude mcp add --transport http runstamp ${mcpUrl} --header "Authorization: Bearer ${secret}"`;
}

export function mcpJsonConfig(mcpUrl: string, secret: string): string {
  const config = {
    mcpServers: {
      runstamp: { type: 'http', url: mcpUrl, headers: { Authorization: `Bearer ${secret}` } },
    },
  };
  return JSON.stringify(config, null, 2);
}

export const APPROVAL_CODE_LENGTH = 8;
// Mirrors the server's alphabet: no 0/O or 1/I.
const APPROVAL_CODE_CHARS = /[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g;

/** The eight code characters from whatever was typed or pasted, or null when it isn't a whole code. */
export function normalizeApprovalCode(input: string): string | null {
  const typed = input.toUpperCase().replace(/[\s-]/g, '');
  if (typed.length !== APPROVAL_CODE_LENGTH || typed.replace(APPROVAL_CODE_CHARS, '') !== typed) return null;
  return typed;
}

/** As-you-type display: uppercase, invalid characters dropped, `XXXX-XXXX`. */
export function formatApprovalCode(input: string): string {
  const typed = input.toUpperCase().replace(APPROVAL_CODE_CHARS, '').slice(0, APPROVAL_CODE_LENGTH);
  return typed.length > 4 ? `${typed.slice(0, 4)}-${typed.slice(4)}` : typed;
}

/** The code carried by a `runstamp://agents/approve?code=XXXXXXXX` link, or null for any other URL. */
export function approvalCodeFromUrl(url: string): string | null {
  const match = /^runstamp:\/\/agents\/approve\/?\?([^#]*)/.exec(url);
  if (!match) return null;
  for (const pair of match[1].split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key !== 'code') continue;
    try {
      return normalizeApprovalCode(decodeURIComponent(value));
    } catch {
      return null;
    }
  }
  return null;
}

export function requestedLabel(createdAt: string, now: Date): string {
  return `Requested ${relativeTime(createdAt, now)}`;
}
