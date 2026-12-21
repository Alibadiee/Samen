import Dexie, { type Table } from 'dexie';
import type { SamenEvent } from '../core/events';

export interface MetaRow {
  key: string;
  value: unknown;
}

export class SamenDb extends Dexie {
  events!: Table<SamenEvent, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'samen') {
    super(name);
    this.version(1).stores({
      events: 'id, profileId, hlc, [profileId+deviceId+seq]',
      meta: 'key',
    });
  }
}
