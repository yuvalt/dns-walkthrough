import { isInTheWay, sameRecord, type CurrentRecord, type DesiredRecord } from './records.ts';

/** Where one desired record stands against what the domain has now. */
export interface RecordState {
  /** The desired record's id. */
  desiredId: string;
  /** `ok`: it is there. `wrong`: a record on its name can be changed into it. `missing`: it must be added. */
  state: 'ok' | 'wrong' | 'missing';
  /** For `wrong`: the record to change. */
  now?: CurrentRecord;
  /** Records on its name that must be removed for it to work. */
  inTheWay: CurrentRecord[];
  /** True when it is there and nothing is in its way. */
  done: boolean;
}

/**
 * Compares the records a product needs with what the domain has now. Exact matches first, then
 * each missing record takes the closest record in its way to change (same type first), and what
 * is still in the way is listed for removal under the record it blocks.
 */
export function compare(desired: DesiredRecord[], current: CurrentRecord[]): RecordState[] {
  const used = new Set<CurrentRecord>();
  const states = new Map<string, RecordState>();

  // Records that are already right.
  for (const d of desired) {
    const match = current.find((c) => !used.has(c) && sameRecord(d, c));
    if (match) used.add(match);
    states.set(d.id, { desiredId: d.id, state: match ? 'ok' : 'missing', inTheWay: [], done: false });
  }

  // A record in the way that can be changed into a missing one, same type first.
  for (const d of desired) {
    const s = states.get(d.id)!;
    if (s.state === 'ok') continue;
    const blocking = current.filter((c) => !used.has(c) && isInTheWay(d, c));
    const now = blocking.find((c) => c.type === d.type) ?? blocking[0];
    if (!now) continue;
    used.add(now);
    s.state = 'wrong';
    s.now = now;
  }

  // Whatever is still in the way goes, under the first record it blocks.
  for (const d of desired) {
    const s = states.get(d.id)!;
    for (const c of current) {
      if (used.has(c) || !isInTheWay(d, c)) continue;
      used.add(c);
      s.inTheWay.push(c);
    }
    s.done = s.state === 'ok' && s.inTheWay.length === 0;
  }

  return desired.map((d) => states.get(d.id)!);
}
