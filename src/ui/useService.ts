import { createContext, useContext, useEffect, useState } from 'react';
import type { SamenService } from '../app/service';

export const ServiceContext = createContext<SamenService | null>(null);

export function useService(): SamenService {
  const s = useContext(ServiceContext);
  if (!s) throw new Error('ServiceContext missing');
  return s;
}

/** Re-run an async read whenever local data or sync state changes. */
export function useLive<T>(read: (s: SamenService) => Promise<T>, deps: unknown[] = []): T | undefined {
  const s = useService();
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    const load = () => read(s).then((v) => alive && setValue(v));
    void load();
    const off = s.subscribe(() => void load());
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, ...deps]);
  return value;
}
