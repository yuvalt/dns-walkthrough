import { Resolver } from 'node:dns/promises';
import type { CurrentRecord } from './records.ts';

/** What `lookup` asks for. */
export interface LookupOptions {
  /** Names relative to the domain to look up: `@`, `www`, `_dmarc`. Defaults to `@` and `www`. */
  names?: string[];
  /** DNS servers to ask, such as the domain's own nameservers' addresses. Defaults to the system's. */
  servers?: string[];
}

/** What a domain has now, from DNS. */
export interface LookupResult {
  /** The domain's nameservers. */
  nameservers: string[];
  /** Its records on the names asked about, ready for `plan()` and `compare()`. */
  records: CurrentRecord[];
}

/** The tags a CAA record can carry, as Node returns them. */
const CAA_TAGS = ['issue', 'issuewild', 'iodef', 'contactemail', 'contactphone'] as const;

/** A CAA record as its zone-file line writes it: `0 issue "letsencrypt.org"`. */
function caaValue(r: Awaited<ReturnType<Resolver['resolveCaa']>>[number]): string {
  const tag = CAA_TAGS.find((t) => r[t] !== undefined) ?? 'issue';
  return `${r.critical} ${tag} "${r[tag] ?? ''}"`;
}

/** Codes that mean "nothing there", not a failure. */
const EMPTY = new Set(['ENODATA', 'ENOTFOUND', 'ENONAME']);

async function orEmpty<T>(p: Promise<T[]>): Promise<T[]> {
  try {
    return await p;
  } catch (e) {
    if (EMPTY.has((e as NodeJS.ErrnoException).code ?? '')) return [];
    throw e;
  }
}

/**
 * Looks up a domain's nameservers and its records on the given names, server-side. A browser
 * cannot do this; pass the result to the browser instead.
 */
export async function lookup(domain: string, options: LookupOptions = {}): Promise<LookupResult> {
  const resolver = new Resolver();
  if (options.servers?.length) resolver.setServers(options.servers);

  const nameservers = await orEmpty(resolver.resolveNs(domain));
  const records: CurrentRecord[] = [];

  for (const name of options.names ?? ['@', 'www']) {
    const host = name === '@' ? domain : `${name}.${domain}`;

    // A CNAME answers alone; when there is one, nothing else can be on the name.
    const cname = await orEmpty(resolver.resolveCname(host));
    if (cname.length) {
      records.push(...cname.map((value) => ({ type: 'CNAME', name, value })));
      continue;
    }

    const [a, aaaa, txt, mx, caa] = await Promise.all([
      orEmpty(resolver.resolve4(host, { ttl: true })),
      orEmpty(resolver.resolve6(host, { ttl: true })),
      orEmpty(resolver.resolveTxt(host)),
      orEmpty(resolver.resolveMx(host)),
      orEmpty(resolver.resolveCaa(host)),
    ]);

    records.push(
      ...a.map((r) => ({ type: 'A', name, value: r.address, ttl: r.ttl })),
      ...aaaa.map((r) => ({ type: 'AAAA', name, value: r.address, ttl: r.ttl })),
      ...txt.map((chunks) => ({ type: 'TXT', name, value: chunks.join('') })),
      ...mx.map((r) => ({ type: 'MX', name, value: r.exchange, priority: r.priority })),
      ...caa.map((r) => ({ type: 'CAA', name, value: caaValue(r) })),
    );
  }

  return { nameservers, records };
}
