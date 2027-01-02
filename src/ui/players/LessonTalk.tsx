import { useMemo } from 'react';
import type { Unit } from '../../content/schema';
import { hearsRole, partnerInText, partnerLabel, roleTalk } from '../../learn/role';
import { byPhone, placeOfUnit } from '../cast/places';
import { useApp } from '../context';
import type { ContentOutcome, Kept } from './ContentViews';
import { TalkPlayer, type Said } from './TalkPlayer';

const end = (s: string) => `${s.replace(/\.$/, '')}.`;
/** "A customer who …" is "You are a customer who …"; "You are new at work." stands as it is. */
const part = (role: string) => end(/^(You|Yourself)\b/.test(role) ? role.replace(/^Yourself/, 'Be yourself') : `You are ${role.charAt(0).toLowerCase()}${role.slice(1)}`);

/** The roleplay of a lesson without a key for Claude. */
export function LessonTalk({ unit, saved, onKeep, onSkip, onDone }: { unit: Unit; /** In an evening, where it is not part of a lesson. */ onSkip?: () => void; onDone: (o: ContentOutcome) => void } & Kept) {
  const { learning } = useApp();
  const rp = unit.roleplay;
  const talk = useMemo(() => roleTalk(rp, placeOfUnit(unit.number), byPhone(unit.number)), [rp, unit.number]);
  const other = rp.partnerRole.replace(/^(The|An?|Your) /, (w) => w.toLowerCase());
  const at = saved && typeof saved.id === 'string' && Array.isArray(saved.said) ? { id: saved.id, said: saved.said as Said[] } : undefined;
  return (
    <TalkPlayer
      talk={talk}
      {...(onSkip && { onSkip })}
      lesson={{
        label: partnerLabel(rp),
        they: partnerInText(rp),
        intro: `${part(rp.learnerRole)} You talk with ${end(other)}`,
        goals: rp.goals,
        hears: (turn, heard) => hearsRole(learning.units, turn, heard),
        ...(at && { saved: at }),
        onKeep: (x) => onKeep?.({ ...x }),
        onDone,
      }}
    />
  );
}
