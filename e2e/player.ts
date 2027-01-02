import type { Page } from '@playwright/test';

/**
 * Does the next thing on the screen, whatever task it is, the way a learner would: read, pick, type, check, go on.
 * Answers are guesses; `right` decides whether a wrong one is then marked "I was right", so evenings have a mix of both.
 * With `on`, only while the screen with that heading is still there. Returns the kind of task, or null when there was nothing to press yet.
 */
export function doNext(page: Page, right: boolean, on?: string): Promise<string | null> {
  return page.evaluate(({ right, on }) => {
    const main = document.querySelector('main')!;
    if (on && ![...main.querySelectorAll('h1, h2')].some((h) => h.textContent === on)) return null;
    const shown = (e: Element) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).position === 'fixed';
    const buttons = [...main.querySelectorAll('button')].filter((b) => !b.disabled && shown(b));
    const by = (...texts: string[]) => buttons.find((b) => texts.includes(b.textContent!.trim()));
    const press = (b: HTMLElement, kind: string) => {
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      b.click();
      return kind;
    };
    const type = (el: HTMLInputElement | HTMLTextAreaElement, text: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const block = main.querySelector('[aria-label="Your evening"]')?.getAttribute('aria-valuetext')?.split(', ')[1] ?? '';

    const iWasRight = by('I was right');
    if (iWasRight && right) press(iWasRight, '');
    const simple = by('Turn over', 'Next', 'Show the Dutch', 'Carry on', 'Practise it', 'Show the text', 'Answer questions', 'Show meaning', 'I said it, show me', 'Said it', 'Finish', 'Start', 'Help me', 'Show a whole sentence', 'I said it');
    if (simple) return press(simple, `${block}: ${simple.textContent!.trim()}`);
    const known = by(...(right ? ['Knew it', 'I knew it', 'Mine was fine'] : ['Didn’t know', 'Not yet']));
    if (known) return press(known, `${block}: review`);
    const cont = [...main.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Continue' && !b.disabled);
    if (cont) return press(cont, `${block}: continue`);
    const role = buttons.find((b) => b.classList.contains('role'));
    if (role) return press(role, `${block}: act`);
    const rate = by(right ? 'OK' : 'Hard');
    if (rate) return press(rate, `${block}: shadowing`);

    const area = main.querySelector('textarea');
    const mark = by('Check my text', 'Mark my text');
    if (mark) return press(mark, `${block}: writing`);
    if (area && !area.value) return type(area, 'Hallo, ik ben Ali. Ik woon in Utrecht en ik leer elke avond Nederlands met mijn vrouw.'), `${block}: writing`;
    const send = by('Send');
    if (send) return press(send, `${block}: roleplay`);
    const reply = main.querySelector<HTMLInputElement>('input[aria-label="Your reply"]');
    if (reply && !reply.disabled && !reply.value) return type(reply, 'Ja, dat is goed. Dank u wel.'), `${block}: roleplay`;

    const check = by('Check');
    const tile = buttons.find((b) => b.closest('[aria-label="Words"]'));
    if (tile) return press(tile, `${block}: order`);
    if (check) return press(check, `${block}: check`);
    const empty = [...main.querySelectorAll<HTMLInputElement>('input[type="text"]')].filter((i) => !i.disabled && !i.value);
    if (empty.length) return empty.forEach((i) => type(i, 'dat weet ik niet')), `${block}: type`;
    const match = main.querySelector('.match');
    if (match) {
      // After a wrong pair the board takes no presses for a moment.
      if (match.querySelector('.bad')) return null;
      const [nl, en] = [...match.children].map((c) => [...c.querySelectorAll('button')].filter((b) => !b.disabled));
      if (!nl!.length) return null;
      const on = nl!.find((b) => b.getAttribute('aria-pressed') === 'true');
      if (!on) return press(nl![0]!, `${block}: match`);
      // Each meaning once with this word, until it is the right one.
      const seen = window as unknown as { tried?: Record<string, string[]> };
      const tried = ((seen.tried ??= {})[on.textContent!] ??= []);
      const next = en!.find((b) => !tried.includes(b.textContent!)) ?? (tried.splice(0), en![0]!);
      tried.push(next.textContent!);
      return press(next, `${block}: match`);
    }
    const options = [...main.querySelectorAll<HTMLButtonElement>('.option')].filter((b) => !b.disabled);
    if (options.length) return press(options[0]!, `${block}: choose`);
    return null;
  }, { right, on });
}
