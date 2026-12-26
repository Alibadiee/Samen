import { useCallback, useEffect, useState } from 'react';
import type { Game, Person } from '../account/client';
import { useService } from './useService';

/** Friends and games of a signed-in person, looked up again while this tab is visible. Empty without an account. */
export function useFriends(everyMs: number): { people: Person[] | null; games: Game[]; refresh: () => Promise<void> } {
  const hub = useService().account;
  const [people, setPeople] = useState<Person[] | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const load = useCallback(
    async (alive: () => boolean) => {
      if (!hub) return;
      try {
        const [p, g] = await Promise.all([hub.refreshPeople(), hub.client.games()]);
        if (!alive()) return;
        setPeople(p);
        setGames(g);
      } catch {
        // Offline: friends as last seen.
        const known = await hub.people();
        if (alive()) setPeople(known.map((p) => ({ ...p, online: false })));
      }
    },
    [hub],
  );
  useEffect(() => {
    if (!hub) return;
    let on = true;
    const look = () => void (document.visibilityState !== 'hidden' && load(() => on));
    look();
    const t = setInterval(look, everyMs);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [hub, load, everyMs]);
  return { people, games, refresh: useCallback(() => load(() => true), [load]) };
}
