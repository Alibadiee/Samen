import { useState } from 'react';
import type { Conflict } from '../../core/fold';
import { decodeHlc } from '../../core/hlc';
import { useService } from '../useService';

const FIELD_LABELS: Record<string, string> = {
  displayName: 'Name',
  avatar: 'Avatar',
  dailyGoalMinutes: 'Daily goal (minutes)',
  showPersianNotes: 'Persian notes',
  startUnitId: 'Starting unit',
  targetRetention: 'Review target',
  placement: 'Placement result',
};

function describe(value: unknown): string {
  if (value && typeof value === 'object' && 'startUnitId' in value) return `Start at unit ${(value as { startUnitId: string }).startUnitId}`;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  return String(value);
}

/** Shows every field changed on two computers and lets the person pick one. Nothing is chosen for them. */
export function ConflictCenter({ profileId, conflicts }: { profileId: string; conflicts: Conflict[] }) {
  const service = useService();
  const [error, setError] = useState<string | null>(null);
  if (!conflicts.length) return <p>No conflicts. Everything is in step.</p>;
  return (
    <section aria-label="Conflicts">
      <h2>Changed on two computers</h2>
      <p>Pick the version to keep. The other one stays in the history.</p>
      {error && <p role="alert">{error}</p>}
      {conflicts.map((c) => (
        <fieldset key={c.field}>
          <legend>{FIELD_LABELS[c.field] ?? c.field}</legend>
          {c.candidates.map((cand) => (
            <button
              key={cand.id}
              type="button"
              onClick={() => service.resolveConflict(profileId, c.field, cand.id).catch((e: Error) => setError(e.message))}
            >
              Keep “{describe(cand.value)}”
              <small> changed {new Date(decodeHlc(cand.hlc).wall).toLocaleString()} on {cand.deviceId === service.store.deviceId ? 'this computer' : 'the other computer'}</small>
            </button>
          ))}
        </fieldset>
      ))}
    </section>
  );
}
