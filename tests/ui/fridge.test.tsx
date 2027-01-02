// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { cardState, streetCard } from '../../src/account/street';
import { Learning } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { NOTE_IDEAS } from '../../src/content/noteIdeas';
import { unknownWords } from '../../src/learn/notes';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { Fridge } from '../../src/ui/components/Fridge';
import { UNITS } from '../../src/content/load';

afterEach(cleanup);

describe('notes on the fridge', () => {
  it('a note and a heart travel with the card of the street, and an empty note takes it off', async () => {
    const s = await SamenService.start(`note-${randomUUID()}`, { autoSyncMs: 0 });
    const l = new Learning(s, UNITS);
    const id = await s.createProfile('Negar', 'tulip');
    await l.pinNote(id, ' Zullen we zaterdag fietsen? ');
    await l.likeNote(id, 'n1');
    const seen = cardState(id, JSON.parse(JSON.stringify(streetCard(await s.profileState(id)))) as never);
    expect(seen.note!.text).toBe('Zullen we zaterdag fietsen?');
    expect(seen.likedNote).toBe('n1');
    await l.pinNote(id, 'Tot straks!');
    expect((await s.profileState(id)).note!.text).toBe('Tot straks!');
    await l.pinNote(id, '');
    expect(streetCard(await s.profileState(id)).note).toBeUndefined();
  });

  it('points at words the course does not know, but not at names', () => {
    expect(unknownWords(UNITS, 'Ik ga morgen met Negar naar de markt.')).toEqual([]);
    expect(unknownWords(UNITS, 'Ik hep een fiets. Wij gaan fietsn.')).toEqual(['hep', 'fietsn']);
    expect(NOTE_IDEAS.flatMap((i) => unknownWords(UNITS, i.start))).toEqual([]);
  });

  it('shows the partner’s note, takes a heart, and hangs up an answer', async () => {
    const s = await SamenService.start(`fridge-${randomUUID()}`, { autoSyncMs: 0 });
    const l = new Learning(s, UNITS);
    const [me, her] = [await s.createProfile('Ali', 'bike'), await s.createProfile('Negar', 'tulip')];
    await l.pinNote(her, 'Dank je wel voor de koffie!');
    const spy = { units: UNITS, likeNote: vi.fn(), pinNote: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
    const partner = await s.profileState(her);
    render(
      <AppContext.Provider value={{ learning: spy, profileId: me } as unknown as AppCtx}>
        <Fridge st={await s.profileState(me)} partner={partner} dayStart={Date.now() - 1000_000} />
      </AppContext.Provider>,
    );
    expect(screen.getByText('Negar, today')).toBeTruthy();
    fireEvent.click(screen.getByText('Like it', { exact: false }));
    expect(spy.likeNote).toHaveBeenCalledWith(me, partner.note!.id);
    fireEvent.change(screen.getByLabelText('Write back to Negar'), { target: { value: 'Graag gedaan!' } });
    await act(async () => fireEvent.click(screen.getByText('Hang it up')));
    expect(spy.pinNote).toHaveBeenCalledWith(me, 'Graag gedaan!');
    expect(spy.awardXp).toHaveBeenCalledOnce();
  });
});
