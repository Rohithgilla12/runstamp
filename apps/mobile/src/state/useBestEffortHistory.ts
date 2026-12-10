import { useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { listBestEffortHistory, type BestEffortHistoryEntry } from '../services/bestEfforts';

export type BestEffortHistory =
  | { status: 'loading' }
  | { status: 'ready'; efforts: BestEffortHistoryEntry[] }
  | { status: 'unavailable' };

// A 404 from a backend that predates the endpoint, a network error, or an empty history all leave Records on its fallback.
export function useBestEffortHistory(): BestEffortHistory {
  const { user, getIdToken } = useAuth();
  const [state, setState] = useState<BestEffortHistory>({ status: 'loading' });

  useEffect(() => {
    if (!user) {
      setState({ status: 'unavailable' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      try {
        const resp = await listBestEffortHistory(await getIdToken());
        if (!cancelled) setState(resp.efforts.length > 0 ? { status: 'ready', efforts: resp.efforts } : { status: 'unavailable' });
      } catch {
        if (!cancelled) setState({ status: 'unavailable' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, getIdToken]);

  return state;
}
