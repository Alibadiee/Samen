// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Mishap } from '../../src/ui/components/Mishap';

afterEach(cleanup);

describe('a screen that breaks', () => {
  it('leaves a way on: once more, the start, or another screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    const Part = () => {
      if (broken) throw new Error('no');
      return <p>Fine</p>;
    };
    const onHome = vi.fn();
    const view = (at: string) => (
      <Mishap at={at} onHome={onHome}>
        <Part />
      </Mishap>
    );
    const { rerender } = render(view('a'));
    fireEvent.click(screen.getByText('To the start'));
    expect(onHome).toHaveBeenCalledOnce();
    broken = false;
    fireEvent.click(screen.getByText('Try again'));
    expect(screen.getByText('Fine')).toBeTruthy();
    broken = true;
    rerender(view('b'));
    expect(screen.getByRole('alert')).toBeTruthy();
    broken = false;
    rerender(view('c'));
    expect(screen.getByText('Fine')).toBeTruthy();
    vi.restoreAllMocks();
  });
});
