import { createContext, useContext, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { buildGlossary, lookUp, splitWords, type Gloss } from '../../learn/glossary';
import type { Unit } from '../../content/schema';
import { AppContext } from '../context';
import { Pic } from './Pic';
import { Star } from './Star';

const cache = new WeakMap<object, ReturnType<typeof buildGlossary>>();
function glossaryOf(units: readonly Unit[]) {
  let g = cache.get(units);
  if (!g) cache.set(units, (g = buildGlossary(units)));
  return g;
}

/** Word help written for the text on screen, tried before the course words. */
export const LocalWords = createContext<{ nl: string; en: string }[]>([]);

interface Open {
  word: string;
  index: number;
  gloss: Gloss | undefined;
  x: number;
  y: number;
}

/** Dutch text in which every word can be tapped for its meaning and sound. */
export function Dutch({ text, className }: { text: string; className?: string }) {
  const app = useContext(AppContext);
  const local = useContext(LocalWords);
  const [open, setOpen] = useState<Open | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const help = useRef<HTMLSpanElement>(null);
  const parts = useMemo(() => splitWords(text), [text]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target instanceof Node && (box.current?.contains(e.target) || help.current?.contains(e.target)))) setOpen(null);
    };
    const shut = () => setOpen(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', shut, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', shut, true);
    };
  }, [open]);

  const units = app?.learning?.units;
  if (!app || !units) return <span lang="nl" className={className}>{text}</span>;

  const onClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (!el) return;
    const index = Number(el.dataset.i);
    if (open?.index === index) return setOpen(null);
    const word = parts[index]!.text;
    const own = local.find((x) => x.nl.toLowerCase().replace(/^(de|het|een) /, '') === word.toLowerCase());
    const r = el.getBoundingClientRect();
    setOpen({ word, index, gloss: own ? { label: own.nl, en: own.en } : lookUp(glossaryOf(units), word), x: Math.min(Math.max(r.left + r.width / 2, 140), window.innerWidth - 140), y: r.top });
    void app.adapters.tts.speak(word).catch(() => {});
  };

  return (
    <span lang="nl" className={className} ref={box} onClick={onClick}>
      {parts.map((p, i) =>
        p.isWord ? (
          <span key={i} data-i={i} className={`tap${open?.index === i ? ' on' : ''}`}>
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
      {open && createPortal(
        // Outside the text, because a flashcard turns and moves everything inside it.
        <span ref={help} className={`gloss${open.y < 120 ? ' below' : ''}`} role="status" lang="en" style={{ left: open.x, top: open.y }}>
          {open.gloss?.word && <Pic l={open.gloss.word.lexeme} />}
          <strong lang="nl">{open.gloss?.label ?? open.word}</strong>
          <span>{open.gloss?.en ?? 'This word is not in the course yet.'}</span>
          {open.gloss?.word?.lexeme.fa && app.showPersian && <span lang="fa" dir="rtl">{open.gloss.word.lexeme.fa}</span>}
          {open.gloss?.word && <Star key={open.index} id={`w:${open.gloss.word.unitId}:${open.gloss.word.lexeme.id}`} label={open.gloss.label} />}
        </span>,
        document.body,
      )}
    </span>
  );
}
