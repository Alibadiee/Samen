// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SamenService } from '../../src/app/service';
import { App } from '../../src/ui/App';
import { FakeRelay } from '../../src/sync/fakeRelay';

afterEach(cleanup);

describe('app shell', () => {
  it('creates a learner, shows home, and lets you switch', async () => {
    const service = await SamenService.start(`ui-${Math.random()}`, { autoSyncMs: 0 });
    render(<App service={service} />);
    fireEvent.change(await screen.findByLabelText('New learner'), { target: { value: 'Ali' } });
    fireEvent.click(screen.getByText('Add'));
    expect(await screen.findByText('Hoi Ali!')).toBeTruthy();
    fireEvent.click(screen.getByText('Switch learner'));
    expect(await screen.findByText('Ali')).toBeTruthy();
  });

  it('shows a conflict prompt and resolves it with one click', async () => {
    const relay = new FakeRelay();
    const opts = { relayFactory: () => relay, autoSyncMs: 0 };
    const a = await SamenService.start(`ui-a-${Math.random()}`, opts);
    const b = await SamenService.start(`ui-b-${Math.random()}`, opts);
    await a.pair('https://script.google.com/x', 'c');
    await b.pair('https://script.google.com/x', 'c');
    const p = await a.createProfile('Ali', 'tulip');
    await a.syncNow();
    await b.syncNow();
    await a.changeSetting(p, 'displayName', 'Alireza');
    await b.changeSetting(p, 'displayName', 'Ali B');
    await b.syncNow();
    await a.syncNow();
    render(<App service={a} />);
    const keep = await screen.findByText(/Keep “Ali B”/);
    fireEvent.click(keep);
    await waitFor(() => expect(screen.getByText('No conflicts. Everything is in step.')).toBeTruthy());
    expect(screen.getByText('Hoi Ali B!')).toBeTruthy();
  });

  it('shows a clear message when pairing fails', async () => {
    const relay = new FakeRelay();
    relay.ping = async () => {
      throw new Error('The sync code was rejected. Pair this computer again.');
    };
    const service = await SamenService.start(`ui-p-${Math.random()}`, { relayFactory: () => relay, autoSyncMs: 0 });
    await service.createProfile('Ali', 'tulip');
    render(<App service={service} />);
    fireEvent.change(await screen.findByLabelText('Relay address'), { target: { value: 'https://script.google.com/x' } });
    fireEvent.change(screen.getByLabelText('Sync code'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByText('Pair this computer'));
    expect(await screen.findByText(/sync code was rejected/)).toBeTruthy();
  });
});
