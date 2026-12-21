import type { ConflictField, SamenEvent } from './events';
import { compareHlc } from './hlc';

/**
 * A multi-value register per editable field. Every change names the event it replaced ("base").
 * Changes made on two devices from the same base are concurrent: both stay as "heads" until the
 * person picks one (a conflictResolved event). Nothing is overwritten silently.
 */
export interface RegisterNode<V> {
  id: string;
  hlc: string;
  deviceId: string;
  value: V;
  /** Ids this node replaces. */
  supersedes: string[];
}

export interface RegisterState<V> {
  value: V | undefined;
  /** Id to use as `base` for the next change. Undefined while in conflict. */
  headId: string | null | undefined;
  conflict: null | { field: ConflictField; candidates: RegisterNode<V>[] };
}

export function resolveRegister<V>(field: ConflictField, nodes: RegisterNode<V>[], rootId: string | null): RegisterState<V> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const superseded = new Set<string>();
  for (const n of nodes) for (const s of n.supersedes) superseded.add(s);
  const heads = nodes.filter((n) => !superseded.has(n.id)).sort((a, b) => compareHlc(a.hlc, b.hlc));
  if (heads.length === 0) {
    const root = rootId ? byId.get(rootId) : undefined;
    return { value: root?.value, headId: rootId, conflict: null };
  }
  if (heads.length === 1) return { value: heads[0]!.value, headId: heads[0]!.id, conflict: null };
  // Several heads: show the newest value meanwhile, but flag the conflict for a prompt.
  const newest = heads[heads.length - 1]!;
  return {
    value: newest.value,
    headId: undefined,
    conflict: { field, candidates: heads },
  };
}

/** Build register nodes for one field from a profile's events. */
export function registerNodes(events: SamenEvent[], field: ConflictField, rootEvent: SamenEvent | undefined) {
  const nodes: RegisterNode<unknown>[] = [];
  const rootId = rootEvent?.id ?? null;
  if (rootEvent && rootEvent.type === 'profileCreated' && field !== 'placement' && field in rootEvent.payload) {
    nodes.push({
      id: rootEvent.id,
      hlc: rootEvent.hlc,
      deviceId: rootEvent.deviceId,
      value: (rootEvent.payload as Record<string, unknown>)[field],
      supersedes: [],
    });
  }
  const valueById = new Map<string, unknown>();
  for (const n of nodes) valueById.set(n.id, n.value);
  for (const e of events) {
    if (e.type === 'settingChanged' && e.payload.field === field) {
      // A null base means "changed from the initial value", which is the profileCreated root.
      const supersedes = e.payload.base ? [e.payload.base] : rootId && nodes[0]?.id === rootId ? [rootId] : [];
      nodes.push({ id: e.id, hlc: e.hlc, deviceId: e.deviceId, value: e.payload.value, supersedes });
      valueById.set(e.id, e.payload.value);
    } else if (e.type === 'placementTaken' && field === 'placement') {
      nodes.push({ id: e.id, hlc: e.hlc, deviceId: e.deviceId, value: e.payload, supersedes: e.payload.base ? [e.payload.base] : [] });
      valueById.set(e.id, e.payload);
    }
  }
  // Resolutions in clock order, so a resolution can name an earlier resolution.
  for (const e of events) {
    if (e.type === 'conflictResolved' && e.payload.field === field) {
      nodes.push({
        id: e.id,
        hlc: e.hlc,
        deviceId: e.deviceId,
        value: valueById.get(e.payload.chosenEventId),
        supersedes: [e.payload.chosenEventId, ...e.payload.discardedEventIds],
      });
      valueById.set(e.id, valueById.get(e.payload.chosenEventId));
    }
  }
  return { nodes, rootId: nodes.length && rootId && nodes[0]!.id === rootId ? rootId : null };
}
