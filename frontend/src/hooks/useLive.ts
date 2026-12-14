import { useEffect, useEffectEvent, useState } from 'react';
import { onReconnect } from '../realtime/socket.ts';

/** In case a change is missed (connection lost), the data is also refreshed now and then. */
export const SAFETY_REFRESH_MS = 30_000;

/** Several changes in a row (a job ends and the next one starts) cause a single refresh. */
const DEBOUNCE_MS = 200;

/**
 * Data of the API that keeps itself up to date: it is loaded when the page opens or `key`
 * changes (e.g. the filters), and again whenever the backend announces a change in real
 * time (`subscribe`), after a reconnection, and every 30 s just in case.
 * An answer that arrives after a newer request has been made is ignored.
 */
export function useLive<T>(
  load: () => Promise<T>,
  subscribe: (listener: () => void) => () => void,
  key: string,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadLatest = useEffectEvent(load);

  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const refresh = async () => {
      const request = ++latest;
      try {
        const answer = await loadLatest();
        if (cancelled || request !== latest) return;
        setData(answer);
        setError(null);
      } catch (err) {
        if (!cancelled && request === latest) setError((err as Error).message);
      }
    };
    const refreshSoon = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void refresh(), DEBOUNCE_MS);
    };

    void refresh();
    const stopUpdates = subscribe(refreshSoon);
    const stopReconnect = onReconnect(refreshSoon);
    const timer = setInterval(() => void refresh(), SAFETY_REFRESH_MS);
    return () => {
      cancelled = true;
      stopUpdates();
      stopReconnect();
      clearInterval(timer);
      clearTimeout(debounce);
    };
  }, [key, subscribe]);

  return { data, error };
}
