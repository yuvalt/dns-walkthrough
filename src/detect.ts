import type { Guide } from './schema.ts';

/** The DNS host whose nameservers a domain uses, or `null` when no guide knows them. */
export function detectHost(nameservers: string[], guides: Pick<Guide, 'id' | 'nameservers'>[]): string | null {
  const names = nameservers.map((n) => n.trim().toLowerCase().replace(/\.$/, ''));

  for (const g of guides) {
    const endings = g.nameservers.map((e) => e.toLowerCase());
    if (names.some((n) => endings.some((e) => n === e || n.endsWith('.' + e)))) return g.id;
  }

  return null;
}
