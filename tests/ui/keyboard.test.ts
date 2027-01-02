// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeRoomForKeyboard } from '../../src/ui/keyboard';

const phone = (coarse: boolean) => {
  const view = Object.assign(new EventTarget(), { height: 700, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { value: view, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true });
  window.matchMedia = vi.fn(() => ({ matches: coarse })) as unknown as typeof window.matchMedia;
  return (height: number) => {
    view.height = height;
    view.dispatchEvent(new Event('resize'));
  };
};
const root = document.documentElement;
let stop = () => {};
afterEach(() => {
  stop();
  root.className = '';
  root.removeAttribute('style');
  document.body.innerHTML = '';
});

describe('room for the keyboard of a phone', () => {
  it('lifts the bar above the keyboard while a field is being typed in, and puts it back', () => {
    const to = phone(true);
    stop = makeRoomForKeyboard();
    document.body.innerHTML = '<input type="text"><button>Check</button>';
    document.querySelector('input')!.focus();
    to(360);
    expect(root.classList.contains('typing')).toBe(true);
    expect(root.style.getPropertyValue('--keyboard')).toBe('340px');
    to(700);
    expect(root.classList.contains('typing')).toBe(false);
    expect(root.style.getPropertyValue('--keyboard')).toBe('0px');
  });

  it('leaves the page alone when nothing is being typed, and on a laptop', () => {
    let to = phone(true);
    stop = makeRoomForKeyboard();
    document.body.innerHTML = '<input type="checkbox"><input type="text">';
    document.querySelector('input')!.focus();
    to(360);
    expect(root.classList.contains('typing')).toBe(false);
    stop();
    to = phone(false);
    stop = makeRoomForKeyboard();
    document.querySelector<HTMLInputElement>('[type=text]')!.focus();
    to(360);
    expect(root.classList.contains('typing')).toBe(false);
  });
});
