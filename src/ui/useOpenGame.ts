import { useEffect, useState } from 'react';
import { CoopChannel, type OpenGame } from '../learn/coop';
import { useService } from './useService';

/** A game the partner has just started on the other computer and is waiting in. Checked while this tab is visible. */
export function useOpenGame(profileId: string, everyMs: number, active = true): OpenGame | null {
  const service = useService();
  const [game, setGame] = useState<OpenGame | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const look = async () => {
      if (!service.isPaired || document.visibilityState === 'hidden') return;
      try {
        const relay = await service.coopRelay();
        const g = relay ? await CoopChannel.findOpen(relay, profileId) : null;
        if (alive) setGame(g);
      } catch {
        // Offline: try again next time.
      }
    };
    void look();
    const t = setInterval(() => void look(), everyMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [service, profileId, everyMs, active]);
  return game;
}
