import { useState } from 'react';
import { COOP_INFO } from '../../learn/coop';
import { useApp } from '../context';
import { useFriends } from '../useFriends';

/** A friend's new game, shown on the screens that do not list games themselves. Its check also keeps you "in Samen now". */
export function GameInvite() {
  const { service, go } = useApp();
  const { games } = useFriends(15_000);
  const [later, setLater] = useState<string[]>([]);
  const g = games.find((x) => !x.hosting && !x.mine?.done && !later.includes(x.id) && !service.account!.myAnswers(x).length);
  if (!g) return null;
  return (
    <div className="card soft between game-invite" role="status">
      <strong>
        {g.friendName} wants to play {COOP_INFO[g.meta.mode].title}
      </strong>
      <div className="row">
        <button type="button" className="primary" onClick={() => go({ name: 'coop', join: g.id })}>
          Join {g.friendName}
        </button>
        <button type="button" className="ghost" onClick={() => setLater((l) => [...l, g.id])}>
          Later
        </button>
      </div>
    </div>
  );
}
