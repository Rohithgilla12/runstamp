import { z } from 'zod';
import { apiDelete, apiGet, apiPost } from './api';

const AgentTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  kind: z.enum(['personal', 'oauth']),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

const ListSchema = z.object({ tokens: z.array(AgentTokenSchema) });

const CreatedSchema = z.object({
  token: AgentTokenSchema,
  secret: z.string(),
  mcpUrl: z.string(),
});

const PendingApprovalSchema = z.object({
  clientName: z.string(),
  redirectHost: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  status: z.literal('pending'),
});

export type AgentToken = z.infer<typeof AgentTokenSchema>;
export type CreatedAgentToken = z.infer<typeof CreatedSchema>;
export type PendingApproval = z.infer<typeof PendingApprovalSchema>;

// Strict parses: a create response without its secret is useless, and a bad list lands in the screen's error state.
export async function listAgentTokens(idToken: string | null): Promise<AgentToken[]> {
  const raw = await apiGet<unknown>('/v1/mcp/tokens', { idToken });
  return ListSchema.parse(raw).tokens;
}

export async function createAgentToken(idToken: string | null, name: string): Promise<CreatedAgentToken> {
  const raw = await apiPost<unknown>('/v1/mcp/tokens', { name }, { idToken });
  return CreatedSchema.parse(raw);
}

export function revokeAgentToken(idToken: string | null, id: string): Promise<void> {
  return apiDelete(`/v1/mcp/tokens/${encodeURIComponent(id)}`, { idToken });
}

const approvalPath = (code: string) => `/v1/oauth/requests/${encodeURIComponent(code)}`;

/** Rejects with a 404 ApiError when the code is unknown, already decided, or expired. */
export async function lookupAgentApproval(idToken: string | null, code: string): Promise<PendingApproval> {
  const raw = await apiGet<unknown>(approvalPath(code), { idToken });
  return PendingApprovalSchema.parse(raw);
}

export async function decideAgentApproval(idToken: string | null, code: string, decision: 'approve' | 'deny'): Promise<void> {
  await apiPost<unknown>(`${approvalPath(code)}/${decision}`, {}, { idToken });
}
