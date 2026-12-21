import { useEffect, useState } from 'react';
import type { SamenService } from '../app/service';
import { localDay } from '../core/days';
import { profileStreak } from '../core/fold';
import { BackupPanel } from './screens/BackupPanel';
import { ConflictCenter } from './screens/ConflictCenter';
import { ProfilePicker } from './screens/ProfilePicker';
import { SyncSettings } from './screens/SyncSettings';
import { ServiceContext, useLive } from './useService';

function ProfileHome({ profileId, onSwitch }: { profileId: string; onSwitch: () => void }) {
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const [today] = useState(() => localDay(Date.now(), -new Date().getTimezoneOffset()));
  if (!st) return null;
  const streak = profileStreak(st, today);
  return (
    <main>
      <header>
        <h1>Hoi {st.settings.displayName}!</h1>
        <button type="button" onClick={onSwitch}>
          Switch learner
        </button>
      </header>
      <p>
        {st.xpTotal} XP · {streak.current}-day streak
      </p>
      <ConflictCenter profileId={profileId} conflicts={st.conflicts} />
      <SyncSettings />
      <BackupPanel />
    </main>
  );
}

export function App({ service }: { service: SamenService }) {
  const [profileId, setProfileId] = useState<string | null>(null);
  useEffect(() => {
    void service.store.getMeta('activeProfileId').then((id) => id && setProfileId(id));
    const onVisible = () => document.visibilityState === 'visible' && void service.syncNow();
    document.addEventListener('visibilitychange', onVisible);
    void service.syncNow();
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [service]);
  const pick = (id: string | null) => {
    setProfileId(id);
    void service.store.setMeta('activeProfileId', id);
  };
  return (
    <ServiceContext.Provider value={service}>
      {profileId ? <ProfileHome profileId={profileId} onSwitch={() => pick(null)} /> : <ProfilePicker onPick={pick} />}
    </ServiceContext.Provider>
  );
}
