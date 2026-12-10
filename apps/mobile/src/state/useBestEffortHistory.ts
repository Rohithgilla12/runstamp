import { useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { listBestEffortHistory, type BestEffortHistoryEntry } from '../services/bestEfforts';

export type BestEffortHistory =
  | { status: 'loading' }
  | { status: 'ready'; efforts: BestEffortHistoryEntry[] }
  | { status: 'unavailable' };

const TIMEOUT_MS = 10_000;

// A 404 from a backend that predates the endpoint, a network error, a hung request, or an empty history all leave Records on its fallback.
export function useBestEffortHistory(): BestEffortHistory {
  const { user, getIdToken } = useAuth();
  const [state, setState] = useState<BestEffortHistory>({ status: 'loading' });

  useEffect(() => {
    if (!user) {
      setState({ status: 'unavailable' });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    setState({ status: 'loading' });
    (async () => {
      try {
        const resp = await listBestEffortHistory(await getIdToken(), controller.signal);
        if (!cancelled) setState(resp.efforts.length > 0 ? { status: 'ready', efforts: resp.efforts } : { status: 'unavailable' });
      } catch {
        if (!cancelled) setState({ status: 'unavailable' });
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [user, getIdToken]);

  return state;
}
