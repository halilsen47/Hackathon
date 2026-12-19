import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../api/http";

/** Basit veri yükleme: { data, error, loading, reload }. reload sessizce yeniler (yükleniyor göstermez). */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);

  const reload = useCallback(async () => {
    try {
      setData(await run());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [run]);

  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  return { data, setData, error, loading, reload };
}
