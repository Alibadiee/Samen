// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UNITS } from '../../src/content/load';
import { sentencesWith, splitArticle } from '../../src/learn/ownWords';
import { AddWord } from '../../src/ui/components/AddWord';
import { AppContext, type AppCtx } from '../../src/ui/context';

afterEach(cleanup);

function mount(word?: string, met = false) {
  const learning = { units: UNITS, addWord: vi.fn(() => Promise.resolve('x')), star: vi.fn(() => Promise.resolve()) };
  const ctx = { learning, profileId: 'p1', notice: vi.fn(), go: vi.fn() } as unknown as AppCtx;
  render(
    <AppContext.Provider value={ctx}>
      <AddWord word={word} met={() => met} />
    </AppContext.Provider>,
  );
  return { learning, ctx };
}
const DUTCH = 'Dutch word or phrase, with de or het if you know it';
const MEANING = 'What it means, in English or Persian';

describe('a word of your own', () => {
  it('takes the article apart and finds sentences of the course', () => {
    expect(splitArticle('De bezorger')).toEqual({ article: 'de', lemma: 'bezorger' });
    expect(splitArticle(' eet smakelijk ')).toEqual({ lemma: 'eet smakelijk' });
    expect(sentencesWith('fiets')[0]!.nl).toMatch(/\bfiets\b/i);
    expect(sentencesWith('fie')).toEqual([]);
  });

  it('saves a new word with its meaning and sentence', async () => {
    const { learning } = mount();
    fireEvent.change(screen.getByLabelText(DUTCH), { target: { value: 'de snijplank' } });
    fireEvent.change(screen.getByLabelText(MEANING), { target: { value: 'تخته برش' } });
    fireEvent.change(screen.getByLabelText('The sentence you met it in (if you have it)'), { target: { value: 'Waar is mijn snijplank?' } });
    fireEvent.click(screen.getByText('Add it'));
    await waitFor(() => expect(learning.addWord).toHaveBeenCalledExactlyOnceWith('p1', { nl: 'snijplank', article: 'de', en: 'تخته برش', example: { nl: 'Waar is mijn snijplank?', en: 'تخته برش' } }));
    await waitFor(() => expect((screen.getByLabelText(DUTCH) as HTMLInputElement).value).toBe(''));
  });

  it('does not make a course word twice, unless another meaning was meant', async () => {
    const { learning } = mount('het rooster');
    expect(screen.getByRole('status').textContent).toContain('house 12');
    fireEvent.click(screen.getByText('I mean another word'));
    expect(screen.getByLabelText(MEANING)).toBeTruthy();
    cleanup();
    const again = mount('het rooster');
    fireEvent.click(screen.getByText('Learn it next'));
    await waitFor(() => expect(again.learning.star).toHaveBeenCalledExactlyOnceWith('p1', 'w:u12:l-rooster', true));
    expect(learning.addWord).not.toHaveBeenCalled();
  });
});
