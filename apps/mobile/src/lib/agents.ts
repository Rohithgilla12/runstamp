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
