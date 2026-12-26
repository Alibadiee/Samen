// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SamenService } from '../../src/app/service';
import { App } from '../../src/ui/App';
import { FakeRelay } from '../../src/sync/fakeRelay';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('app shell', () => {
  it('creates a learner, shows home, and lets you switch', async () => {
    const service = await SamenService.start(`ui-${Math.random()}`, { autoSyncMs: 0 });
    render(<App service={service} />);
    fireEvent.change(await screen.findByLabelText('New learner'), { target: { value: 'Ali' } });
    fireEvent.click(screen.getByText('Add'));
    expect(await screen.findByText('Hoi Ali!')).toBeTruthy();
    fireEvent.click(screen.getByText('Switch learner'));
    expect(await screen.findByText('Who are you?')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Ali' })).toBeTruthy();
  });

  it('lets a fresh computer pair from the learner picker', async () => {
    const service = await SamenService.start(`ui-f-${Math.random()}`, { autoSyncMs: 0 });
    render(<App service={service} />);
    fireEvent.click(await screen.findByText(/Already learning on another computer/));
    expect(screen.getByLabelText('Supabase project URL')).toBeTruthy();
  });

  it('a private address asks first when this computer already has its own learners', async () => {
    const relay = new FakeRelay();
    const service = await SamenService.start(`ui-h-${Math.random()}`, { relayFactory: () => relay, autoSyncMs: 0 });
    await service.createProfile('Ali', 'tulip');
    render(<App service={service} invite={{ url: 'https://test.supabase.co', key: 'k', invite: 'CODE', permanent: true }} />);
    const connect = await screen.findByRole('button', { name: 'Connect' });
    expect(service.isPaired).toBe(false);
    fireEvent.click(connect);
    expect(await screen.findByText('Who are you?')).toBeTruthy();
    expect(service.isPaired).toBe(true);
  });

  it('shows a conflict prompt and resolves it with one click', async () => {
    const relay = new FakeRelay();
    const opts = { relayFactory: () => relay, autoSyncMs: 0 };
    const a = await SamenService.start(`ui-a-${Math.random()}`, opts);
    const b = await SamenService.start(`ui-b-${Math.random()}`, opts);
    await a.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    await b.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    const p = await a.createProfile('Ali', 'tulip');
    await a.syncNow();
    await b.syncNow();
    await a.changeSetting(p, 'displayName', 'Alireza');
    await b.changeSetting(p, 'displayName', 'Ali B');
    await b.syncNow();
    await a.syncNow();
    render(<App service={a} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Ali/ }));
    const keep = await screen.findByText(/Keep “Ali B”/);
    fireEvent.click(keep);
    // Home hides the conflict card once nothing is left to choose.
    await waitFor(() => expect(screen.queryByText(/Keep “Ali B”/)).toBeNull());
    expect(await screen.findByText('Hoi Ali B!')).toBeTruthy();
  });

  it('shows a clear message when pairing fails', async () => {
    const relay = new FakeRelay();
    relay.ping = async () => {
      throw new Error('The sync code was rejected. Pair this computer again.');
    };
    const service = await SamenService.start(`ui-p-${Math.random()}`, { relayFactory: () => relay, autoSyncMs: 0 });
    await service.createProfile('Ali', 'tulip');
    render(<App service={service} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ali' }));
    fireEvent.click(await screen.findByText('Settings'));
    fireEvent.change(await screen.findByLabelText('Supabase project URL'), { target: { value: 'https://abcd.supabase.co' } });
    fireEvent.change(screen.getByLabelText('Publishable key'), { target: { value: 'sb_publishable_x' } });
    fireEvent.change(screen.getByLabelText('Sync code'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByText('Pair this computer'));
    expect(await screen.findByText(/sync code was rejected/)).toBeTruthy();
  });
});
