import { fireEvent, screen, within } from '@testing-library/react';
import type { Exercise } from '../../src/content/schema';

/** Answer an exercise correctly (or deliberately wrongly) through the UI. Pass `scope` to search inside one container. */
export function answer(e: Exercise, right: boolean, scope = screen as Pick<typeof screen, 'getByLabelText' | 'getAllByRole' | 'getByText' | 'queryByText'>) {
  switch (e.kind) {
    case 'gapFill':
      e.gaps.forEach((g, i) => fireEvent.change(scope.getByLabelText(`Gap ${i + 1}`), { target: { value: right ? g[0] : 'xyzzy' } }));
      break;
    case 'wordOrder': {
      const tokens = right ? e.answers[0]!.split(/\s+/) : [...e.tiles].reverse();
      const words = scope.getByLabelText('Words');
      const norm = (s: string) => s.toLowerCase().replace(/[.,!?]/g, '');
      for (const t of tokens) {
        const btn = within(words)
          .getAllByRole('button')
          .find((b) => !(b as HTMLButtonElement).disabled && norm(b.textContent ?? '') === norm(t));
        if (!btn) throw new Error(`No tile for ${t}`);
        fireEvent.click(btn);
      }
      // The last tile of a right sentence checks it.
      if (!scope.queryByText('Check')) return;
      // A reversed order can be right for a two-word palindrome; the content never has one.
      break;
    }
    case 'multipleChoice':
    case 'listenChoose': {
      const idx = right ? e.correct : (e.correct + 1) % e.options.length;
      fireEvent.click(scope.getAllByRole('radio')[idx]!);
      // One tap answers; only a test still has "Check".
      if (!scope.queryByText('Check')) return;
      break;
    }
    case 'minimalPair':
      fireEvent.click(scope.getByText(e.pair[right ? e.say : ((1 - e.say) as 0 | 1)]));
      if (!scope.queryByText('Check')) return;
      break;
    case 'shadowing':
      fireEvent.click(scope.getByText(right ? 'OK' : 'Hard'));
      return;
    default: {
      const input = scope.getAllByRole('textbox').at(-1)!;
      fireEvent.change(input, { target: { value: right ? e.answers[0] : 'helemaal fout antwoord hier' } });
    }
  }
  fireEvent.click(scope.getByText('Check'));
  // A wrong answer gets a hint and one more try: give the same one again.
  const again = scope.queryByText('Check');
  if (!right && again) fireEvent.click(again);
}

