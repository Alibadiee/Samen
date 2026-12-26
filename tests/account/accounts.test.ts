import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AccountHub } from '../../src/account/hub';
import { moveHistory } from '../../src/account/move';
import { syncPlaces } from '../../src/account/places';
import { cardState, streetCard } from '../../src/account/street';
import { Learning } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { UNITS } from '../../src/content/load';
import { houses } from '../../src/learn/street';
import { SupabaseRelay } from '../../src/sync/supabaseRelay';
import { accountConfig } from '../../src/account/config';
import { readGoogleReturn } from '../../src/account/auth';
import { PROJECT, startProject, memory } from './harness';
import { TEST_KEY } from '../sync/supabaseHarness';

// Each test starts its own Postgres, which is slow on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

type Project = Awaited<ReturnType<typeof startProject>>;
type SignedIn = Awaited<ReturnType<Project['signIn']>>;

/** Ali first (with the sync code), then a friend through his link. */
async function friends() {
  const p = await startProject();
  const ali = await p.signIn('ali@example.com', 'Ali A');
  expect(await ali.client.join('Ali', { code: p.code })).toEqual({ ok: true });
  const noor = await p.signIn('noor@example.com', 'Noor N');
  expect(await noor.client.join('Noor', { invite: (await ali.client.invite()).secret })).toEqual({ ok: true, friend: 'Ali' });
  return { p, ali, noor, aliId: ali.auth.session!.user.id, noorId: noor.auth.session!.user.id };
}

async function device(who: SignedIn, profileId: string, create?: string) {
  const hub = new AccountHub(who.client, profileId, UNITS, who.storage);
  const service = await SamenService.start(`acc-${randomUUID()}`, { account: hub, autoSyncMs: 0 });
  const learning = new Learning(service, UNITS);
  hub.attach(service, learning);
  if (create) await service.createProfile(create, 'tulip', profileId);
  return { hub, service, learning };
}

const meta = { v: 1 as const, mode: 'wordDuel' as const, seed: 's', upToUnit: 1, count: 2 };
const right = { answers: [{ itemId: 'a', correct: true, ms: 1000 }], done: true };

describe('who gets in', () => {
  it('needs an invite or the sync code', async () => {
    const p = await startProject();
    const stranger = await p.signIn('x@example.com', 'X');
    expect(await stranger.client.me()).toEqual({ member: false });
    expect(await stranger.client.join('X')).toEqual({ ok: false, reason: 'uninvited' });
    expect(await stranger.client.join('X', { code: 'WRONG' })).toEqual({ ok: false, reason: 'code' });
    expect(await stranger.client.join('X', { invite: 'nope' })).toEqual({ ok: false, reason: 'invite' });
    await expect(stranger.client.list('')).rejects.toThrow(/not joined/);
  });

  it('or being the first person in a project that never had a sync code', async () => {
    const fresh = await startProject({ older: false });
    const first = await fresh.signIn('a@example.com', 'A');
    expect(await first.client.join('A')).toEqual({ ok: true });
    const second = await fresh.signIn('b@example.com', 'B');
    expect(await second.client.join('B')).toEqual({ ok: false, reason: 'uninvited' });
  });

  it('an invite link works once and not for yourself', async () => {
    const { p, ali } = await friends();
    const { secret } = await ali.client.invite();
    expect(await ali.client.join('Ali', { invite: secret })).toEqual({ ok: false, reason: 'own-invite' });
    const b = await p.signIn('b@example.com', 'B');
    expect(await b.client.join('B', { invite: secret })).toEqual({ ok: true, friend: 'Ali' });
    const c = await p.signIn('c@example.com', 'C');
    expect(await c.client.join('C', { invite: secret })).toEqual({ ok: false, reason: 'invite' });
    await p.db.exec(`insert into samen_friend_invites select acct_hash_('old'), '${ali.auth.session!.user.id}', now() - interval '1 minute'`);
    expect(await c.client.join('C', { invite: 'old' })).toEqual({ ok: false, reason: 'invite' });
  });

  it('running the script again keeps everything', async () => {
    const { p, ali } = await friends();
    await ali.client.write('profiles/a.txt', 'x');
    await p.db.exec(readFileSync(new URL('../../supabase/accounts.sql', import.meta.url), 'utf8'));
    expect(await ali.client.people()).toHaveLength(1);
    expect(await ali.client.readMany(['profiles/a.txt'])).toEqual({ 'profiles/a.txt': 'x' });
  });
});

describe('privacy', () => {
  it('nobody reads or changes someone else’s files, not even a friend', async () => {
    const { ali, noor } = await friends();
    await ali.client.write('profiles/p/secret.txt', 'ali');
    expect(await noor.client.list('')).toEqual([]);
    expect(await noor.client.readMany(['profiles/p/secret.txt'])).toEqual({ 'profiles/p/secret.txt': null });
    await noor.client.write('profiles/p/secret.txt', 'noor');
    await noor.client.trash('profiles/p/secret.txt');
    expect(await ali.client.readMany(['profiles/p/secret.txt'])).toEqual({ 'profiles/p/secret.txt': 'ali' });
  });

  it('tables and helpers are closed to visitors and signed-in people; visitors can call nothing', async () => {
    const { p, aliId } = await friends();
    const fns = (await p.db.query<{ proname: string }>(`select proname from pg_proc where proname like 'acct\\_%'`)).rows.map((r) => r.proname);
    expect(fns.length).toBeGreaterThan(25);
    for (const fn of fns) {
      const may = async (role: string) => (await p.db.query<{ ok: boolean }>(`select bool_and(has_function_privilege($1, oid, 'execute')) as ok from pg_proc where proname = $2`, [role, fn])).rows[0]!.ok;
      expect([fn, await may('anon')]).toEqual([fn, false]);
      expect([fn, await may('authenticated')]).toEqual([fn, !fn.endsWith('_')]);
    }
    const tables = (await p.db.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public' and tablename like 'samen%'`)).rows;
    expect(tables.length).toBe(9);
    for (const { tablename } of tables)
      for (const role of ['anon', 'authenticated'])
        for (const right of ['select', 'insert', 'update', 'delete'])
          expect((await p.db.query<{ ok: boolean }>('select has_table_privilege($1, $2, $3) as ok', [role, tablename, right])).rows[0]!.ok).toBe(false);
    expect((await p.rpc('authenticated', null, 'acct_me', {})).body).toMatchObject({ message: 'samen:signed-out' });
    expect((await p.rpc('anon', aliId, 'acct_list', { p_prefix: '' })).status).toBe(401);
  });

  it('a friend sees a name and a house number; the street needs a yes from both', async () => {
    const { ali, noor, aliId, noorId } = await friends();
    const card = { v: 1 as const, name: 'Ali', lessons: ['u01/les-1'], days: ['2026-12-26'], xpByDay: {}, xpTotal: 30 };
    await ali.client.publish('Ali', { unit: 3 }, card);
    const seen = async () => (await noor.client.people())[0]!;
    expect(await seen()).toMatchObject({ id: aliId, name: 'Ali', unit: 3, partner: false, street: null });
    await noor.client.partner(aliId, true);
    expect(await seen()).toMatchObject({ partner: false, askedByMe: true, street: null });
    expect((await ali.client.people())[0]).toMatchObject({ askedByThem: true, street: null });
    await ali.client.partner(noorId, true);
    expect(await seen()).toMatchObject({ partner: true, street: { xpTotal: 30 } });
    await noor.client.partner(aliId, false);
    expect(await seen()).toMatchObject({ partner: false, askedByThem: false, street: null });
  });

  it('one partner each, and strangers cannot be asked', async () => {
    const { p, ali, noor, aliId, noorId } = await friends();
    const c = await p.signIn('c@example.com', 'C');
    await c.client.join('C', { invite: (await ali.client.invite()).secret });
    const cId = c.auth.session!.user.id;
    await expect(c.client.partner(noorId, true)).rejects.toThrow(/not connected/);
    await expect(c.client.startGame(noorId, meta)).rejects.toThrow(/not connected/);
    await noor.client.partner(aliId, true);
    await ali.client.partner(noorId, true);
    await expect(c.client.partner(aliId, true)).rejects.toThrow(/already has a partner/);
    await expect(ali.client.partner(cId, true)).rejects.toThrow(/already has a partner/);
  });

  it('deleting an account removes the person and everything of theirs', async () => {
    const { p, ali, noor, aliId, noorId } = await friends();
    await noor.client.write('profiles/x.txt', 'x');
    await noor.client.startGame(aliId, meta);
    await noor.client.deleteMe();
    for (const [t, c] of [['samen_members', 'user_id'], ['samen_account_files', 'owner'], ['samen_games', 'host'], ['auth.users', 'id']])
      expect((await p.db.query(`select 1 from ${t} where ${c} = '${noorId}'`)).rows).toEqual([]);
    expect(await ali.client.people()).toEqual([]);
  });
});

describe('staying signed in', () => {
  it('renews an old sign-in by itself, once for many calls', async () => {
    const { p, ali } = await friends();
    for (const a of p.access.values()) a.until = 0;
    p.state.calls = [];
    await Promise.all([ali.client.me(), ali.client.people(), ali.client.games()]);
    expect(p.state.calls.filter((c) => c === '/auth/v1/token')).toHaveLength(1);
  });

  it('signing out everywhere ends the other device, which keeps its work and says so', async () => {
    const { p, ali } = await friends();
    const phone = await p.signIn('ali@example.com', 'Ali A');
    const id = randomUUID();
    await phone.client.setProfile(id);
    const { service } = await device(phone, id, 'Ali');
    await service.syncNow();
    await ali.auth.signOut(true);
    for (const a of p.access.values()) a.until = 0;
    await service.changeSetting(id, 'dailyGoalMinutes', 20);
    const r = await service.syncNow();
    expect(r!.issues[0]).toMatchObject({ kind: 'auth', message: expect.stringContaining('Sign in again') });
    expect(phone.auth.session).toMatchObject({ ended: true });
    expect(await service.store.hasUnsent()).toBe(true);
    expect((await service.profileState(id)).settings.dailyGoalMinutes).toBe(20);
  });

  it('being offline is not being signed out', async () => {
    const { p, ali } = await friends();
    for (const a of p.access.values()) a.until = 0;
    p.state.offline = true;
    await expect(ali.client.me()).rejects.toThrow(/Network/);
    expect(ali.auth.session!.ended).toBeUndefined();
    p.state.offline = false;
    expect((await ali.client.me()).member).toBe(true);
  });

  it('refuses an answer from Google that was not asked for here', async () => {
    const p = await startProject();
    const { auth } = await p.signIn('a@example.com', 'A');
    await expect(auth.finishGoogle({ idToken: 'x', state: 'y' })).rejects.toThrow(/not started here/);
    expect(readGoogleReturn('#state=s&id_token=t')).toEqual({ idToken: 't', state: 's' });
    expect(readGoogleReturn('#error=access_denied&state=s')).toEqual({ error: 'access_denied', state: 's' });
    expect(readGoogleReturn('#home=abc')).toBeNull();
  });

  it('accounts need all three public values', () => {
    expect(accountConfig({ VITE_SUPABASE_URL: 'https://a.supabase.co/', VITE_SUPABASE_KEY: 'k' })).toBeNull();
    expect(accountConfig({ VITE_SUPABASE_URL: 'https://a.supabase.co/', VITE_SUPABASE_KEY: 'k', VITE_GOOGLE_CLIENT_ID: 'g' })).toEqual({ url: 'https://a.supabase.co', key: 'k', googleClientId: 'g' });
  });
});

describe('two devices of one person', () => {
  it('practice on the laptop is on the phone, and the place in a lesson too', async () => {
    const { p, ali } = await friends();
    const id = randomUUID();
    await ali.client.setProfile(id);
    const laptop = await device(ali, id, 'Ali');
    await laptop.learning.completeLesson(id, 'u01', UNITS[0]!.lessons[0]!.id, 0.9, 60_000);
    const place = { step: 3, of: 9, scores: [1], again: [], ms: 5, at: Date.now() };
    ali.storage.setItem(`samen.place.${id}.u01/les-2`, JSON.stringify(place));
    expect((await laptop.service.syncNow())!.status).toBe('synced');

    const onPhone = await p.signIn('ali@example.com', 'Ali A');
    const phone = await device(onPhone, id);
    expect((await phone.service.syncNow())!.status).toBe('synced');
    expect((await phone.service.profileState(id)).xpTotal).toBeGreaterThan(0);
    expect(JSON.parse(onPhone.storage.getItem(`samen.place.${id}.u01/les-2`)!)).toEqual(place);

    // Finished on the phone: the older place on the laptop goes too.
    onPhone.storage.setItem(`samen.place.${id}.u01/les-2`, JSON.stringify({ at: place.at + 1000, gone: true }));
    await syncPlaces(onPhone.client, onPhone.storage, id);
    await syncPlaces(ali.client, ali.storage, id);
    expect(JSON.parse(ali.storage.getItem(`samen.place.${id}.u01/les-2`)!)).toMatchObject({ gone: true });
  });

  it('keeps no snapshots online and at most two backups', async () => {
    const { ali } = await friends();
    const id = randomUUID();
    const { service } = await device(ali, id, 'Ali');
    for (let k = 0; k < 4; k++) {
      await service.store.setMeta('lastBackupAt', 0);
      await service.syncNow();
    }
    const paths = (await ali.client.list('')).map((f) => f.path);
    expect(paths.filter((x) => x.startsWith('backups/')).length).toBeLessThanOrEqual(2);
    expect(paths.some((x) => x.includes('snapshots'))).toBe(false);
  });
});

describe('moving older progress', () => {
  async function olderLaptop(p: Project, db = `old-${randomUUID()}`) {
    const s = await SamenService.start(db, { autoSyncMs: 0, relayFactory: (c) => new SupabaseRelay({ ...c, fetch: p.fetchShim, sleep: async () => {} }) });
    await s.pair({ url: PROJECT, key: TEST_KEY, code: p.code });
    return s;
  }

  it('brings a learner’s whole history from both laptops, and only theirs; the old copy stays', async () => {
    const p = await startProject();
    const one = await olderLaptop(p);
    const two = await olderLaptop(p);
    const aliP = await one.createProfile('Ali', 'tulip');
    const negarP = await two.createProfile('Negar', 'tulip');
    const lessons = UNITS[0]!.lessons;
    for (let i = 0; i < 300; i++) await new Learning(one, UNITS).review(aliP, `w:u01:x${i}:r`, 3, 1000);
    await new Learning(one, UNITS).completeLesson(aliP, 'u01', lessons[0]!.id, 1, 1000);
    await one.syncNow();
    await two.syncNow();
    // Ali also practised on Negar's laptop.
    await new Learning(two, UNITS).completeLesson(aliP, 'u01', lessons[1]!.id, 1, 1000);
    await new Learning(two, UNITS).completeLesson(negarP, 'u01', lessons[0]!.id, 1, 1000);
    await two.syncNow();
    const oldFiles = (await p.db.query('select path, content from samen_files order by path')).rows;

    // A connected laptop's own access is enough to join.
    const ali = await p.signIn('ali@example.com', 'Ali A');
    expect(await ali.client.join('Ali', { code: (await one.store.getMeta('relay'))!.code })).toEqual({ ok: true });
    await ali.client.setProfile(aliP);
    const { events } = await moveHistory(one, ali.client, aliP);
    expect(events).toBeGreaterThan(300);

    const { service } = await device(ali, aliP);
    expect((await service.syncNow())!.status).toBe('synced');
    const [was, is] = [await one.profileState(aliP), await service.profileState(aliP)];
    expect(is).toEqual(was);
    expect(Object.keys(is.lessons)).toHaveLength(2);
    expect((await service.profiles()).map((x) => x.displayName)).toEqual(['Ali']);
    expect((await p.db.query(`select path, content from samen_files where path not like 'backups/%' order by path`)).rows).toEqual(oldFiles.filter((f) => !(f as { path: string }).path.startsWith('backups/')));

    // Negar signs in: partners at once, Ali's learner is taken, and hers can't be claimed by someone else.
    const negar = await p.signIn('negar@example.com', 'Negar N');
    await negar.client.join('Negar', { code: p.code });
    expect((await negar.client.me()).taken).toEqual([aliP]);
    await expect(negar.client.setProfile(aliP)).rejects.toThrow(/belongs to another/);
    await negar.client.setProfile(negarP);
    expect((await negar.client.people())[0]).toMatchObject({ name: 'Ali', partner: true });

    // Something done later without the account is brought by moving again; nothing is doubled.
    await new Learning(two, UNITS).completeLesson(aliP, 'u01', lessons[2]!.id, 1, 1000);
    await moveHistory(two, ali.client, aliP);
    await moveHistory(one, ali.client, aliP);
    await service.syncNow();
    expect(Object.keys((await service.profileState(aliP)).lessons)).toHaveLength(3);
    expect((await service.profileState(aliP)).xpTotal).toBe((await two.profileState(aliP)).xpTotal);
  });

  it('stops without changing anything when offline, and says when something did not arrive', async () => {
    const p = await startProject();
    const one = await olderLaptop(p);
    const id = await one.createProfile('Ali', 'tulip');
    const ali = await p.signIn('ali@example.com', 'Ali A');
    await ali.client.join('Ali', { code: p.code });
    p.state.offline = true;
    await expect(moveHistory(one, ali.client, id)).rejects.toThrow(/internet connection/);
    p.state.offline = false;
    const lossy = Object.assign(Object.create(ali.client) as typeof ali.client, { write: async () => ({ path: '', size: 0, modified: 0 }) });
    await expect(moveHistory(one, lossy, id)).rejects.toThrow(/did not arrive/);
  });
});

describe('games between friends', () => {
  it('a friend can finish later; each gets the result and XP once, whatever the device', async () => {
    const { p, ali, noor, noorId } = await friends();
    const [a, n] = [randomUUID(), randomUUID()];
    await ali.client.setProfile(a);
    await noor.client.setProfile(n);
    const A = await device(ali, a, 'Ali');
    const N = await device(noor, n, 'Noor');
    const g = await ali.client.startGame(noorId, meta);
    // The connection drops on the last answer: it is sent with the next sync.
    p.state.offline = true;
    await expect(A.hub.saveGame(g.id, right)).rejects.toThrow();
    p.state.offline = false;
    expect(A.hub.myAnswers(g)).toEqual(right.answers);
    await A.service.syncNow();
    expect((await A.service.profileState(a)).coopResults).toEqual([]);

    const theirs = (await noor.client.games())[0]!;
    expect(theirs).toMatchObject({ hosting: false, friendName: 'Ali', mine: null, theirs: { done: true } });
    const done = await N.hub.saveGame(g.id, { answers: [{ itemId: 'a', correct: false, ms: 1 }], done: true });
    expect(await N.hub.collect(done)).toBeGreaterThan(0);

    await A.service.syncNow();
    await A.service.syncNow();
    const st = await A.service.profileState(a);
    expect(st.coopResults).toHaveLength(1);
    expect(st.coopResults[0]).toMatchObject({ sessionId: g.id, partnerProfileId: n });
    const phone = await device(await p.signIn('ali@example.com', 'Ali A'), a);
    await phone.service.syncNow();
    expect((await phone.service.profileState(a)).coopResults).toHaveLength(1);
    // A finished side is final.
    await ali.client.putGame(g.id, { answers: [], done: false });
    expect((await ali.client.game(g.id)).mine).toEqual(right);
  });

  it('a game on one device counts for both, and others cannot see or touch a game', async () => {
    const { p, ali, noor, noorId } = await friends();
    const g = await ali.client.startGame(noorId, meta, right, right);
    expect((await noor.client.games())[0]).toMatchObject({ id: g.id, seen: false, mine: right });
    await expect(ali.client.startGame(noorId, meta, null, right)).rejects.toThrow(/not-finished/);
    const c = await p.signIn('c@example.com', 'C');
    await c.client.join('C', { invite: (await ali.client.invite()).secret });
    await expect(c.client.game(g.id)).rejects.toThrow(/over or was taken back/);
    await expect(c.client.putGame(g.id, right)).rejects.toThrow(/over or was taken back/);
    expect(await c.client.collectGame(g.id)).toBe(false);
    await c.client.cancelGame(g.id);
    expect(await ali.client.games()).toHaveLength(1);
  });

  it('an unfinished game ends after 48 hours', async () => {
    const { p, ali, noor, noorId } = await friends();
    await ali.client.startGame(noorId, meta);
    await p.db.exec(`update samen_games set created = now() - interval '49 hours'`);
    expect(await noor.client.games()).toEqual([]);
  });
});

it('a partner’s card draws the same street as their full history, without anything private', async () => {
  const s = await SamenService.start(`card-${randomUUID()}`, { autoSyncMs: 0 });
  const id = await s.createProfile('Negar', 'tulip');
  const l = new Learning(s, UNITS);
  for (const x of UNITS[0]!.lessons) await l.completeLesson(id, 'u01', x.id, 0.8, 1000);
  await l.completeLesson(id, 'u01', 'test', 0.4, 1000);
  await l.review(id, 'w:u01:x:r', 1, 1000);
  const st = await s.profileState(id);
  const card = JSON.parse(JSON.stringify(streetCard(st))) as ReturnType<typeof streetCard>;
  expect(houses(UNITS, cardState(id, card))).toEqual(houses(UNITS, st));
  expect(card.lessons).not.toContain('u01/test');
  expect(Object.keys(card).sort()).toEqual(['days', 'lessons', 'name', 'v', 'xpByDay', 'xpTotal']);
  expect(memory().keys()).toEqual([]);
});
