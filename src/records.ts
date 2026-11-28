import type { RecordType } from './schema.ts';

/**
 * What a desired record pushes aside on its name.
 * - `address`: other A and AAAA records (a website's address).
 * - `sameType`: other records of its own type (MX).
 * - `allOnName`: everything (a CNAME cannot share its name).
 * - `none`: nothing; it sits beside what is there (most TXT, CAA).
 * - `{ prefix }`: TXT records starting the same way (`v=spf1`: only one SPF record may exist).
 */
export type Replaces = 'address' | 'sameType' | 'allOnName' | 'none' | { prefix: string };

/** A record the product needs on the domain. */
export interface DesiredRecord {
  /** The caller's own id for it, carried into the plan and the comparison. */
  id: string;
  /** Its type. */
  type: RecordType;
  /** Its name, relative to the domain: `@` for the domain itself, `www`, `_dmarc`. */
  name: string;
  /** Its value: an address, a host name, or text. */
  value: string;
  /** MX only: its priority. */
  priority?: number;
  /** The caller's words for it ("www.harbourhair.com", "Sending email"). */
  label?: string;
  /** What it pushes aside; the type's default when absent. */
  replaces?: Replaces;
}

/** A record the domain has now, as a lookup or the host's API returns it. */
export interface CurrentRecord {
  /** Its type, as returned (`A`, `CNAME`, …). */
  type: string;
  /** Its name, relative to the domain (`@`, `www`). Use `normalizeName` on a full name. */
  name: string;
  /** Its value. */
  value: string;
  /** MX only: its priority. */
  priority?: number;
  /** Seconds a resolver may keep it. */
  ttl?: number;
}

/** What a record of each type pushes aside when the caller does not say. */
export function defaultReplaces(type: RecordType): Replaces {
  if (type === 'A' || type === 'AAAA') return 'address';
  if (type === 'CNAME') return 'allOnName';
  if (type === 'MX') return 'sameType';
  return 'none';
}

/** A name relative to the domain: `@` for the domain itself, lowercase, no trailing dot. */
export function normalizeName(name: string, domain: string): string {
  const n = name.trim().toLowerCase().replace(/\.$/, '');
  const d = domain.trim().toLowerCase().replace(/\.$/, '');
  if (n === '' || n === '@' || n === d) return '@';
  if (n.endsWith('.' + d)) return n.slice(0, -(d.length + 1));
  return n;
}

/** A value as it compares: host names lowercase without the trailing dot, text without quotes. */
export function normalizeValue(type: string, value: string): string {
  const v = value.trim();
  if (type === 'TXT') return v.replace(/^"(.*)"$/s, '$1').replace(/"\s*"/g, '');
  if (type === 'CNAME' || type === 'MX' || type === 'NS') return v.toLowerCase().replace(/\.$/, '');
  return v.toLowerCase();
}

/** A current record normalised for comparing. */
export function normalizeCurrent(r: CurrentRecord, domain: string): CurrentRecord {
  return { ...r, type: r.type.toUpperCase(), name: normalizeName(r.name, domain), value: normalizeValue(r.type.toUpperCase(), r.value) };
}

/** True when the domain already has exactly this record. */
export function sameRecord(d: DesiredRecord, c: CurrentRecord): boolean {
  if (d.type !== c.type || d.name !== c.name) return false;
  if (normalizeValue(d.type, d.value) !== normalizeValue(c.type, c.value)) return false;
  return d.type !== 'MX' || d.priority === c.priority;
}

/** True when `c` must go, or be changed, for `d` to work. */
export function isInTheWay(d: DesiredRecord, c: CurrentRecord): boolean {
  if (c.name !== d.name) return false;

  // A CNAME shares its name with nothing, whichever side of it is new.
  if (c.type === 'CNAME' && d.type !== 'CNAME') return true;

  const replaces = d.replaces ?? defaultReplaces(d.type);
  if (replaces === 'allOnName') return true;
  if (replaces === 'address') return c.type === 'A' || c.type === 'AAAA';
  if (replaces === 'sameType') return c.type === d.type;
  if (replaces === 'none') return false;
  return c.type === 'TXT' && normalizeValue('TXT', c.value).startsWith(replaces.prefix);
}
