import type { CurrentRecord, DesiredRecord } from '../src/index.ts';

/** What a website builder asks for: an address on the domain itself, and www pointing at its host. */
export const WEBSITE: DesiredRecord[] = [
  { id: 'apex', type: 'A', name: '@', value: '203.0.113.10', label: 'The domain itself' },
  { id: 'www', type: 'CNAME', name: 'www', value: 'sites.example.net', label: 'www' },
];

/** A starting point: what a domain at one host has before the reader begins. */
export interface Scenario {
  /** Shown in the example's switch. */
  label: string;
  /** The domain. */
  domain: string;
  /** Its nameservers. */
  nameservers: string[];
  /** Its records on @ and www, as a lookup returns them. */
  current: CurrentRecord[];
}

const GODADDY_NS = ['ns51.domaincontrol.com.', 'ns52.domaincontrol.com.'];
const NAMECHEAP_NS = ['dns1.registrar-servers.com.', 'dns2.registrar-servers.com.'];

/** Starting points per host, from domains seen while capturing. */
export const SCENARIOS: Record<string, Record<string, Scenario>> = {
  godaddy: {
    fresh: {
      label: 'A new GoDaddy domain',
      domain: 'harbourhair.com',
      nameservers: GODADDY_NS,
      current: [
        { type: 'A', name: '@', value: '15.197.148.33' },
        { type: 'CNAME', name: 'www', value: 'harbourhair.com.' },
      ],
    },
    oldSite: {
      label: 'An old website on it',
      domain: 'harbourhair.com',
      nameservers: GODADDY_NS,
      current: [
        { type: 'A', name: '@', value: '198.51.100.25' },
        { type: 'CNAME', name: 'www', value: 'harbourhair.com.' },
      ],
    },
    wwwAsAddress: {
      label: 'www as an address, nothing on the domain',
      domain: 'harbourhair.com',
      nameservers: GODADDY_NS,
      current: [{ type: 'A', name: 'www', value: '198.51.100.25' }],
    },
    ipv6: {
      label: 'An old IPv6 address on it',
      domain: 'harbourhair.com',
      nameservers: GODADDY_NS,
      current: [
        { type: 'A', name: '@', value: '15.197.148.33' },
        { type: 'AAAA', name: '@', value: '2001:db8::7' },
        { type: 'CNAME', name: 'www', value: 'harbourhair.com.' },
      ],
    },
  },
  namecheap: {
    fresh: {
      label: 'A new Namecheap domain',
      domain: 'harbourhair.com',
      nameservers: NAMECHEAP_NS,
      current: [
        { type: 'A', name: '@', value: '192.0.2.44' },
        { type: 'CNAME', name: 'www', value: 'parkingpage.namecheap.com.' },
      ],
    },
    twoAddresses: {
      label: 'A site with two addresses',
      domain: 'harbourhair.com',
      nameservers: NAMECHEAP_NS,
      current: [
        { type: 'A', name: '@', value: '198.51.100.6' },
        { type: 'A', name: '@', value: '198.51.100.7' },
        { type: 'CNAME', name: 'www', value: 'sites.framer.app.' },
      ],
    },
  },
  squarespace: {
    site: {
      label: 'A Squarespace site on it',
      domain: 'harbourhair.com',
      nameservers: [],
      current: [
        { type: 'A', name: '@', value: '198.185.159.144' },
        { type: 'A', name: '@', value: '198.185.159.145' },
        { type: 'CNAME', name: 'www', value: 'ext-cust.squarespace.com.' },
      ],
    },
    empty: { label: 'Nothing on it yet', domain: 'harbourhair.com', nameservers: [], current: [] },
  },
};
