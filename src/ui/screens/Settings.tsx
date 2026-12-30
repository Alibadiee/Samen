import { useState } from 'react';
import type { SettingField } from '../../core/events';
import { useApp } from '../context';
import { playSound, setSounds, soundsOn } from '../sound';
import { useLive } from '../useService';
import { AccountPanel } from './AccountPanel';
import { BackupPanel } from './BackupPanel';
import { ConflictCenter } from './ConflictCenter';
import { KeysPanel } from './KeysPanel';
import { SyncSettings } from './SyncSettings';

function ProfileSettings() {
  const { service, profileId, go } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const [err, setErr] = useState<string | null>(null);
  const [sounds, setSoundsState] = useState(soundsOn);
  const [name, setName] = useState<string | null>(null);
  if (!st) return null;
  const change = async (field: SettingField, value: unknown) => {
    setErr(null);
    try {
      await service.changeSetting(profileId, field, value);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <fieldset>
      <legend>Learner: {st.settings.displayName}</legend>
      <label>
        Name
        <input
          type="text"
          value={name ?? st.settings.displayName}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name && name.trim() && name !== st.settings.displayName && void change('displayName', name.trim())}
        />
      </label>
      <label>
        Daily goal: {st.settings.dailyGoalMinutes} minutes
        <input type="range" min={10} max={120} step={5} value={st.settings.dailyGoalMinutes} onChange={(e) => void change('dailyGoalMinutes', Number(e.target.value))} />
      </label>
      <label className="row">
        <input type="checkbox" style={{ width: 'auto' }} checked={st.settings.showPersianNotes} onChange={(e) => void change('showPersianNotes', e.target.checked)} /> Show Persian notes (فارسی)
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={sounds}
          onChange={(e) => {
            setSounds(e.target.checked);
            setSoundsState(e.target.checked);
            playSound('right');
          }}
        />{' '}
        Sounds on this computer
      </label>
      <label>
        Review strictness: aim to remember {Math.round(st.settings.targetRetention * 100)}% of words
        <input type="range" min={0.8} max={0.97} step={0.01} value={st.settings.targetRetention} onChange={(e) => void change('targetRetention', Number(e.target.value))} />
        <span className="small muted">Higher means more reviews. 90% suits most learners.</span>
      </label>
      <button type="button" onClick={() => go({ name: 'placement' })}>
        Retake the placement test
      </button>
      {err && <p role="alert" className="feedback bad">{err}</p>}
      {st.conflicts.length > 0 && <ConflictCenter profileId={profileId} conflicts={st.conflicts} />}
    </fieldset>
  );
}

export function Settings() {
  const { service, onSignIn } = useApp();
  return (
    <section className="settings">
      <h1>Settings</h1>
      <ProfileSettings />
      {service.account ? (
        <AccountPanel />
      ) : onSignIn ? (
        <section className="stack" aria-label="Account">
          <h2>Your account</h2>
          <p>You are practising without an account, so your progress is only on this device. With a username and password it is on every phone and laptop.</p>
          <button type="button" className="primary" onClick={onSignIn}>
            Sign in
          </button>
        </section>
      ) : (
        <SyncSettings />
      )}
      <KeysPanel />
      <BackupPanel />
    </section>
  );
}
