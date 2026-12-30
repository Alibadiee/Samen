import { COOP_INFO, togetherMode } from '../../learn/coop';
import { useApp } from '../context';
import { useFriends } from '../useFriends';

/** At the end of the evening: ten minutes for two, with whoever is there. */
export function PlayAfter() {
  const { learning, service, go } = useApp();
  const { people, games } = useFriends(8_000);
  if (!service.account || !people?.length) return null;
  const waiting = games.find((g) => !g.hosting && !g.mine?.done);
  const mode = togetherMode(learning.today());
  const near = [...people].sort((a, b) => Number(b.online) - Number(a.online) || Number(b.partner) - Number(a.partner))[0]!;
  const friend = (waiting && people.find((p) => p.id === waiting.friendId)) ?? near;
  return (
    <div className="card soft between together">
      <div>
        <strong>{waiting ? `${waiting.friendName} is waiting for you` : `Ten minutes with ${friend.name}?`}</strong>
        <p className="small muted">
          {waiting ? COOP_INFO[waiting.meta.mode].title : COOP_INFO[mode].title}
          {friend.online ? `. ${friend.name} is in Samen now.` : `. ${friend.name} is not here now and can play their half later.`}
        </p>
      </div>
      <button type="button" onClick={() => go(waiting ? { name: 'coop', join: waiting.id, evening: true } : { name: 'coop', play: friend.id, evening: true })}>
        {waiting ? `Join ${waiting.friendName}` : `Play with ${friend.name}`}
      </button>
    </div>
  );
}
