import { useCallback, useEffect, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Today, refreshed when the screen regains focus or the app returns on a new calendar day. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  // Keeps the old Date when the day is unchanged so memos keyed on it stay warm.
  const refresh = useCallback(() => {
    const now = new Date();
    setToday((prev) => (sameDay(prev, now) ? prev : now));
  }, []);
  useFocusEffect(refresh);
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  return today;
}
