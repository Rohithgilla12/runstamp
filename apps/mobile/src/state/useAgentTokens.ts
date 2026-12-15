import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  createAgentToken,
  listAgentTokens,
  revokeAgentToken,
  type AgentToken,
  type CreatedAgentToken,
} from '../services/agentTokens';

export type AgentTokensState =
  | { status: 'loading' }
  | { status: 'ready'; tokens: AgentToken[] }
  | { status: 'error' };

export interface AgentTokens {
  state: AgentTokensState;
  refresh: () => Promise<void>;
  create: (name: string) => Promise<CreatedAgentToken>;
  revoke: (id: string) => Promise<void>;
}

export function useAgentTokens(): AgentTokens {
  const { user, getIdToken } = useAuth();
  const [state, setState] = useState<AgentTokensState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    if (!user) return;
    setState({ status: 'loading' });
    try {
      setState({ status: 'ready', tokens: await listAgentTokens(await getIdToken()) });
    } catch {
      setState({ status: 'error' });
    }
  }, [user, getIdToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const create = useCallback(async (name: string) => {
    const created = await createAgentToken(await getIdToken(), name);
    setState((s) => (s.status === 'ready' ? { status: 'ready', tokens: [created.token, ...s.tokens] } : s));
    return created;
  }, [getIdToken]);

  const revoke = useCallback(async (id: string) => {
    await revokeAgentToken(await getIdToken(), id);
    setState((s) => (s.status === 'ready' ? { status: 'ready', tokens: s.tokens.filter((t) => t.id !== id) } : s));
  }, [getIdToken]);

  return { state, refresh, create, revoke };
}
