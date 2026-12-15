import { describe, expect, it } from 'vitest';

import {
  agentName,
  approvalCodeFromUrl,
  claudeCodeCommand,
  connectedLabel,
  DEFAULT_AGENT_NAME,
  formatApprovalCode,
  lastUsedLabel,
  mcpJsonConfig,
  normalizeApprovalCode,
  relativeTime,
  requestedLabel,
  shortDate,
} from '../agents';

const now = new Date(2026, 11, 15, 12, 0, 0);
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('relativeTime', () => {
  it('steps from minutes to hours to days to a date', () => {
    expect(relativeTime(ago(20_000), now)).toBe('just now');
    expect(relativeTime(ago(5 * MIN), now)).toBe('5 min ago');
    expect(relativeTime(ago(59 * MIN), now)).toBe('59 min ago');
    expect(relativeTime(ago(3 * HOUR), now)).toBe('3 h ago');
    expect(relativeTime(ago(30 * HOUR), now)).toBe('yesterday');
    expect(relativeTime(ago(4 * DAY), now)).toBe('4 days ago');
    expect(relativeTime(new Date(2026, 9, 2, 8).toISOString(), now)).toBe('on 2 Oct 2026');
  });

  it('treats a timestamp slightly ahead of the device clock as just now', () => {
    expect(relativeTime(ago(-30_000), now)).toBe('just now');
  });
});

describe('lastUsedLabel', () => {
  it('says never used for a null timestamp', () => {
    expect(lastUsedLabel(null, now)).toBe('Never used');
  });

  it('prefixes the relative time', () => {
    expect(lastUsedLabel(ago(2 * HOUR), now)).toBe('Last used 2 h ago');
  });
});

describe('shortDate', () => {
  it('formats day, month and year in local time', () => {
    expect(shortDate(new Date(2026, 10, 12, 9).toISOString())).toBe('12 Nov 2026');
  });
});

describe('agentName', () => {
  it('falls back to the default for blank input', () => {
    expect(agentName('   ')).toBe(DEFAULT_AGENT_NAME);
  });

  it('trims and caps at 40 characters', () => {
    expect(agentName('  Claude Desktop  ')).toBe('Claude Desktop');
    expect(agentName('x'.repeat(50))).toHaveLength(40);
  });
});

describe('connectedLabel', () => {
  it('reads not connected at zero and counts otherwise', () => {
    expect(connectedLabel(0)).toBe('Not connected');
    expect(connectedLabel(3)).toBe('3 connected');
  });
});

describe('snippets', () => {
  const url = 'https://api.runstamp.app/mcp';
  const secret = 'rsk_abc123';

  it('builds the Claude Code command with the real secret', () => {
    expect(claudeCodeCommand(url, secret)).toBe(
      'claude mcp add --transport http runstamp https://api.runstamp.app/mcp --header "Authorization: Bearer rsk_abc123"',
    );
  });

  it('builds a JSON config that parses back to the MCP server entry', () => {
    expect(JSON.parse(mcpJsonConfig(url, secret))).toEqual({
      mcpServers: {
        runstamp: { type: 'http', url, headers: { Authorization: 'Bearer rsk_abc123' } },
      },
    });
  });
});

describe('normalizeApprovalCode', () => {
  it('accepts a code with or without the dash, in any case, with stray spaces', () => {
    expect(normalizeApprovalCode('ABCD2345')).toBe('ABCD2345');
    expect(normalizeApprovalCode('abcd-2345')).toBe('ABCD2345');
    expect(normalizeApprovalCode(' abcd 2345 ')).toBe('ABCD2345');
  });

  it('rejects a partial code, an overlong one, and letters the alphabet leaves out', () => {
    expect(normalizeApprovalCode('ABCD234')).toBeNull();
    expect(normalizeApprovalCode('ABCD23456')).toBeNull();
    expect(normalizeApprovalCode('ABCD234O')).toBeNull();
    expect(normalizeApprovalCode('ABCD2341')).toBeNull();
    expect(normalizeApprovalCode('ABCD_345')).toBeNull();
    expect(normalizeApprovalCode('')).toBeNull();
  });
});

describe('formatApprovalCode', () => {
  it('uppercases and adds the dash once the fifth character arrives', () => {
    expect(formatApprovalCode('abcd')).toBe('ABCD');
    expect(formatApprovalCode('abcd2')).toBe('ABCD-2');
    expect(formatApprovalCode('abcd2345')).toBe('ABCD-2345');
  });

  it('is stable on its own output, so the dash can be deleted through', () => {
    expect(formatApprovalCode('ABCD-2345')).toBe('ABCD-2345');
    expect(formatApprovalCode('ABCD-')).toBe('ABCD');
  });

  it('drops characters outside the alphabet and anything past eight', () => {
    expect(formatApprovalCode('a0b1c!d')).toBe('ABCD');
    expect(formatApprovalCode('ABCD2345XYZ')).toBe('ABCD-2345');
  });

  it('round-trips through normalizeApprovalCode', () => {
    expect(normalizeApprovalCode(formatApprovalCode('wz9cgltc'))).toBe('WZ9CGLTC');
  });
});

describe('approvalCodeFromUrl', () => {
  it('reads the code from the approve link the authorize page shows', () => {
    expect(approvalCodeFromUrl('runstamp://agents/approve?code=WZ9CGLTC')).toBe('WZ9CGLTC');
    expect(approvalCodeFromUrl('runstamp://agents/approve?code=wz9c-gltc')).toBe('WZ9CGLTC');
    expect(approvalCodeFromUrl('runstamp://agents/approve/?src=web&code=WZ9CGLTC')).toBe('WZ9CGLTC');
  });

  it('ignores other links and malformed codes', () => {
    expect(approvalCodeFromUrl('runstamp://strava/connected')).toBeNull();
    expect(approvalCodeFromUrl('runstamp://agents/approve')).toBeNull();
    expect(approvalCodeFromUrl('runstamp://agents/approve?code=SHORT')).toBeNull();
    expect(approvalCodeFromUrl('runstamp://agents/approve?code=%E0%A4%A')).toBeNull();
    expect(approvalCodeFromUrl('https://evil.example/agents/approve?code=WZ9CGLTC')).toBeNull();
    expect(approvalCodeFromUrl('runstamp://agents/approved?code=WZ9CGLTC')).toBeNull();
  });
});

describe('requestedLabel', () => {
  it('prefixes the relative time', () => {
    expect(requestedLabel(ago(3 * MIN), now)).toBe('Requested 3 min ago');
    expect(requestedLabel(ago(10_000), now)).toBe('Requested just now');
  });
});
