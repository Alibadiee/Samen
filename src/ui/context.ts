import { createContext, useContext } from 'react';
import type { Learning } from '../app/learning';
import type { SamenService } from '../app/service';
import type { KeyStore } from '../adapters/keys';
import type { Adapters } from '../adapters/registry';

export type Route =
  | { name: 'home' }
  | { name: 'session' }
  | { name: 'units' }
  | { name: 'lesson'; unitId: string; lessonId: string }
  | { name: 'placement' }
  | { name: 'report' }
  | { name: 'coop'; /** A game to join. */ join?: string; /** A friend to start tonight's ten minutes with. */ play?: string; /** Opened from the end of an evening: goes back there. */ evening?: boolean }
  | { name: 'words'; /** A word to put in, and where it was found. */ add?: string; sentence?: string }
  | { name: 'trouble' }
  | { name: 'saved' }
  | { name: 'stories'; /** The story to play; without it, all of them. */ id?: string }
  | { name: 'talks'; /** The conversation to have; without it, all of them. */ id?: string }
  | { name: 'book'; /** The chapter to read; without it, the whole book. */ id?: string }
  | { name: 'gym'; /** The ladder to do; without it, all of them. */ id?: string }
  | { name: 'sounds'; /** The sound to do; without it, all of them. */ id?: string }
  | { name: 'listen'; /** Starts this at once. */ mode?: 'gym' | 'drive'; /** Only the chapters that were read. */ book?: boolean }
  | { name: 'settings' };

export interface AppCtx {
  service: SamenService;
  learning: Learning;
  adapters: Adapters;
  keys: KeyStore;
  reloadAdapters: () => Promise<void>;
  profileId: string;
  showPersian: boolean;
  /** Words and phrases saved with the star, as card ids without a direction. */
  starred?: ReadonlySet<string>;
  go: (r: Route) => void;
  /** Set when someone practises without an account in a Samen that has accounts. */
  onSignIn?: () => void;
  /** Note shown when an AI call fell back to offline marking. */
  notice: (text: string) => void;
}

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(AppContext);
  if (!c) throw new Error('AppContext missing');
  return c;
}
