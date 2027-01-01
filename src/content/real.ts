import { z } from 'zod';
import raw from '../../content/real.json';
import type { SpokenLine } from './spoken';

/** Dutch as people really say it: words that shrink, and little words that change the tone. Books leave these out. */
const Text = z.string().min(1).max(260);
export const Real = z.strictObject({
  id: z.string().regex(/^[a-z-]+$/),
  title: Text,
  level: z.enum(['A1.2', 'A2.1', 'A2.2', 'B1']),
  why: Text,
  fa: Text,
  lines: z
    .array(
      z.strictObject({
        /** As it is said, with what it is about between stars. */
        nl: z.string().regex(/\*[^*]+\*/),
        /** The same in careful, complete Dutch. */
        full: Text,
        en: Text,
        wrong: z.array(Text).length(2),
      }),
    )
    .length(6),
});
export const RealFile = z.array(Real).min(1);
export type Real = z.infer<typeof Real>;

export const REAL = raw as unknown as Real[];
export const realLines = (r: Real): SpokenLine[] => r.lines.map((l) => ({ text: l.nl.replaceAll('*', '') }));
