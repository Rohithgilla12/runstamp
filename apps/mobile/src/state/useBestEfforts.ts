import { useCallback, useEffect, useState } from 'react';
import { isPlausibleEffort, resolveBestEfforts } from '../analytics/prProgression';
import { useAuth } from './AuthContext';
import { listBestEffortHistory, listBestEfforts, type BestEffort } from '../services/bestEfforts';

interface UseBestEffortsState {
  efforts: BestEffort[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

export function useBestEfforts(): UseBestEffortsState {
  const { user, getIdToken } = useAuth();
  const [efforts, setEfforts] = useState<BestEffort[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchOnce = useCallback(async () => {
    if (!user) {
      setEfforts([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const idToken = await getIdToken();
      const resp = await listBestEfforts(idToken);
      const raw = resp.efforts ?? [];
      if (raw.some((e) => !isPlausibleEffort(e))) {
        try {
          const hist = await listBestEffortHistory(idToken);
          setEfforts(resolveBestEfforts(raw, hist.efforts));
          return;
        } catch {
          // Fall through to plausible entries from /v1/best-efforts if history fails.
        }
      }
      setEfforts(resolveBestEfforts(raw));
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setLoading(false);
    }
  }, [user, getIdToken]);

  useEffect(() => {
    fetchOnce();
  }, [fetchOnce]);

  return { efforts, loading, error, refresh: fetchOnce };
}
