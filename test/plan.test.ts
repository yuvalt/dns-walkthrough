import { describe, expect, it } from 'vitest';
import { compare, detectHost, plan, type CurrentRecord, type DesiredRecord, type Plan, type Part } from '../src/index.ts';
import { hostIds, loadGuide } from './load.ts';
import { SCENARIOS, WEBSITE, type Scenario } from './scenarios.ts';

const ASSETS = '/dns-guides';

function planFor(host: string, scenario: Scenario, desired: DesiredRecord[] = WEBSITE): Plan {
  return plan({
    domain: scenario.domain,
    desired,
    current: scenario.current,
    guide: loadGuide(host),
    nameservers: scenario.nameservers,
    assetBase: ASSETS,
  });
}

const text = (parts: Part[]): string => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
const ids = (p: Plan): string[] => p.steps.map((s) => s.id);

describe('GoDaddy', () => {
  it('edits both records on a new domain', () => {
    const p = planFor('godaddy', SCENARIOS.godaddy!.fresh!);

    expect(p.actions.map((a) => [a.id, a.kind])).toEqual([
      ['apex-edit', 'edit'],
      ['www-edit', 'edit'],
    ]);
    expect(ids(p)).toEqual([
      'open.sign-in',
      'open.dns-page',
      'apex-edit.find-row',
      'apex-edit.change-value',
      'www-edit.find-row',
      'www-edit.change-value',
    ]);
  });

  it('shows the parked address as GoDaddy does, and the reader\'s own nameservers', () => {
    const p = planFor('godaddy', SCENARIOS.godaddy!.fresh!);
    const slots = p.steps.find((s) => s.id === 'apex-edit.find-row')!.picture!.slots.map((s) => s.text);

    expect(slots).toContain('Parked');
    expect(slots).toContain('@');
    expect(slots).toContain('ns51.domaincontrol.com.');
    expect(slots).toContain('Primary nameserver: ns51.domaincontrol.com.');
  });

  it('writes the value to type into the edit form, and offers it to copy', () => {
    const step = planFor('godaddy', SCENARIOS.godaddy!.fresh!).steps.find((s) => s.id === 'apex-edit.change-value')!;

    expect(text(step.text)).toBe('Replace what is in Value with 203.0.113.10, then click Save.');
    expect(step.values).toEqual([{ field: 'value', label: 'Value', copy: '203.0.113.10' }]);
    expect(step.picture!.src).toBe('/dns-guides/godaddy/pictures/edit-A.jpg');
    expect(step.picture!.slots.map((s) => s.text)).toContain('203.0.113.10');
  });

  it('adds what is missing, and changes the type of a record that has the wrong one', () => {
    const p = planFor('godaddy', SCENARIOS.godaddy!.wwwAsAddress!);

    expect(ids(p)).toEqual([
      'open.sign-in',
      'open.dns-page',
      'apex-add.add-new',
      'apex-add.fill',
      'apex-add.save',
      'www-edit.find-row',
      'www-edit.change-type',
      'www-edit.change-value',
    ]);
    expect(text(p.steps.find((s) => s.id === 'www-edit.change-type')!.text)).toBe('Change Type to CNAME.');
  });

  it('removes an old IPv6 address before changing the address', () => {
    const p = planFor('godaddy', SCENARIOS.godaddy!.ipv6!);

    expect(p.actions.map((a) => a.id)).toEqual(['apex-remove-1', 'apex-edit', 'www-edit']);
    expect(text(p.steps.find((s) => s.id === 'apex-remove-1.find-bin')!.text)).toBe(
      'Find the row with Type AAAA, Name @ and Value 2001:db8::7, and click its bin.',
    );
  });

  it('highlights the row of the record a step is about', () => {
    const p = planFor('godaddy', SCENARIOS.godaddy!.fresh!);
    const apexRow = p.steps.find((s) => s.id === 'apex-edit.find-row')!.picture!.highlights[0]!.rect;
    const wwwRow = p.steps.find((s) => s.id === 'www-edit.find-row')!.picture!.highlights[0]!.rect;

    expect(apexRow[1]).toBeLessThan(wwwRow[1]);
  });
});

describe('Namecheap', () => {
  it('removes the second address, and speaks in Namecheap\'s words', () => {
    const p = planFor('namecheap', SCENARIOS.namecheap!.twoAddresses!);

    expect(p.actions.map((a) => a.id)).toEqual(['apex-remove-1', 'apex-edit', 'www-edit']);
    expect(text(p.steps.find((s) => s.id === 'apex-remove-1.find-bin')!.text)).toBe(
      'Find the row with Type A Record, Host @ and Value 198.51.100.7, and click its bin.',
    );
    expect(p.steps.find((s) => s.id === 'www-edit.change-value')!.values[0]!.label).toBe('Value');

    // The list's @ row is drawn as the one to remove, then as the one left to change.
    const atRow = (id: string) => p.steps.find((s) => s.id === id)!.picture!.slots.map((s) => s.text);
    expect(atRow('apex-remove-1.find-bin')).toContain('198.51.100.7');
    expect(atRow('apex-edit.find-row')).toContain('198.51.100.6');
    expect(atRow('apex-edit.find-row')).not.toContain('198.51.100.7');
    // Only that row's bin is ringed.
    expect(p.steps.find((s) => s.id === 'apex-remove-1.find-bin')!.picture!.highlights).toHaveLength(2);
  });

  it('opens the domain\'s own Advanced DNS page', () => {
    const p = planFor('namecheap', SCENARIOS.namecheap!.fresh!);
    expect(p.steps[0]!.opens).toBe('https://ap.www.namecheap.com/Domains/DomainControlPanel/harbourhair.com/advancedns');
  });
});

describe('email records', () => {
  const EMAIL: DesiredRecord[] = [
    { id: 'mx', type: 'MX', name: 'send', value: 'feedback-smtp.example.net', priority: 10 },
    { id: 'spf', type: 'TXT', name: 'send', value: 'v=spf1 include:example.net ~all' },
  ];
  const empty = { label: '', domain: 'harbourhair.com', nameservers: [], current: [] };

  it('adds an MX under Mail Settings at Namecheap, and a TXT under Host Records', () => {
    const p = planFor('namecheap', empty, EMAIL);

    expect(ids(p)).toEqual(['open.sign-in', 'open.dns-page', 'mx-add.mail-add', 'mx-add.mail-fill', 'spf-add.add-new', 'spf-add.fill']);
    expect(p.steps.find((s) => s.id === 'mx-add.mail-fill')!.values.map((v) => [v.label, v.copy])).toEqual([
      ['Host', 'send'],
      ['Mail Server', 'feedback-smtp.example.net'],
      ['Priority', '10'],
    ]);
    expect(p.steps.find((s) => s.id === 'spf-add.fill')!.picture!.src).toBe('/dns-guides/namecheap/pictures/add-TXT.jpg');
  });

  it('adds an MX with its priority at GoDaddy, and changes an MX already on the name', () => {
    const added = planFor('godaddy', empty, EMAIL);
    expect(ids(added)).toContain('mx-add.fill-mx');
    expect(ids(added)).not.toContain('mx-add.fill');
    expect(added.steps.find((s) => s.id === 'mx-add.save')!.picture!.src).toBe('/dns-guides/godaddy/pictures/add-MX.jpg');

    const dkim: DesiredRecord = { id: 'dkim', type: 'TXT', name: 'resend._domainkey', value: `p=${'M'.repeat(200)}` };
    const drawn = planFor('godaddy', empty, [dkim]).steps.find((s) => s.id === 'dkim-add.fill')!.picture!.slots;
    const value = drawn.find((s) => s.text.startsWith('p='))!.text;
    expect(value.endsWith('…')).toBe(true);
    expect(value.length).toBeLessThan(40);

    const changed = planFor('godaddy', { ...empty, current: [{ type: 'MX', name: 'send', value: 'old.example.net', priority: 5 }] }, EMAIL);
    expect(ids(changed)).toContain('mx-edit.change-mx');
    expect(ids(changed)).not.toContain('mx-edit.change-value');
  });
});

describe('Squarespace, written before it was captured', () => {
  it('walks through in text alone, and says so', () => {
    const p = planFor('squarespace', SCENARIOS.squarespace!.empty!);

    expect(p.steps.every((s) => !s.picture)).toBe(true);
    expect(ids(p)).toEqual(['open.sign-in', 'open.dns-page', 'apex-add.add-new', 'apex-add.fill', 'www-add.add-new', 'www-add.fill']);
    expect(p.problems).toEqual([
      { desiredId: 'apex', code: 'textOnly' },
      { desiredId: 'www', code: 'textOnly' },
    ]);
    expect(p.steps.find((s) => s.id === 'apex-add.fill')!.values.map((v) => v.label)).toEqual(['Host', 'Data']);
  });
});

describe('every host', () => {
  it.each(hostIds())('%s: nothing to do when everything is right', (host) => {
    const current: CurrentRecord[] = [
      { type: 'A', name: '@', value: '203.0.113.10' },
      { type: 'CNAME', name: 'www', value: 'sites.example.net.' },
    ];
    const p = plan({ domain: 'harbourhair.com', desired: WEBSITE, current, guide: loadGuide(host), assetBase: ASSETS });

    expect(p.steps).toEqual([]);
    expect(p.states.every((s) => s.done)).toBe(true);
  });

  it.each(hostIds())('%s: a CNAME on the domain itself is a problem', (host) => {
    const desired: DesiredRecord[] = [{ id: 'apex', type: 'CNAME', name: '@', value: 'sites.example.net' }];
    const p = plan({ domain: 'harbourhair.com', desired, current: [], guide: loadGuide(host), assetBase: ASSETS });

    expect(p.problems.map((x) => x.code)).toContain('apexCnameUnsupported');
  });
});

describe('compare', () => {
  it('changes the existing SPF record and leaves other TXT records alone', () => {
    const desired: DesiredRecord[] = [
      { id: 'spf', type: 'TXT', name: '@', value: 'v=spf1 include:_spf.example.net ~all', replaces: { prefix: 'v=spf1' } },
    ];
    const current: CurrentRecord[] = [
      { type: 'TXT', name: '@', value: 'google-site-verification=abc' },
      { type: 'TXT', name: '@', value: 'v=spf1 include:_spf.google.com ~all' },
    ];
    const [s] = compare(desired, current);

    expect(s!.state).toBe('wrong');
    expect(s!.now!.value).toBe('v=spf1 include:_spf.google.com ~all');
    expect(s!.inTheWay).toEqual([]);
  });

  it('adds a TXT record beside others when it replaces nothing', () => {
    const desired: DesiredRecord[] = [{ id: 'verify', type: 'TXT', name: '@', value: 'example-verify=123' }];
    const [s] = compare(desired, [{ type: 'TXT', name: '@', value: 'v=spf1 ~all' }]);

    expect(s!.state).toBe('missing');
  });

  it('changes one MX record and removes the others', () => {
    const desired: DesiredRecord[] = [{ id: 'mx', type: 'MX', name: '@', value: 'mx.example.net', priority: 10 }];
    const current: CurrentRecord[] = [
      { type: 'MX', name: '@', value: 'aspmx.l.google.com', priority: 1 },
      { type: 'MX', name: '@', value: 'alt1.aspmx.l.google.com', priority: 5 },
    ];
    const [s] = compare(desired, current);

    expect(s!.state).toBe('wrong');
    expect(s!.inTheWay).toHaveLength(1);
  });

  it('treats a CNAME on the name as in the way of anything else', () => {
    const desired: DesiredRecord[] = [{ id: 'txt', type: 'TXT', name: 'mail', value: 'x' }];
    const [s] = compare(desired, [{ type: 'CNAME', name: 'mail', value: 'elsewhere.example.net' }]);

    expect(s!.state).toBe('wrong');
  });
});

describe('detectHost', () => {
  const guides = hostIds().map(loadGuide);

  it('knows a host by its nameservers, with or without the trailing dot', () => {
    expect(detectHost(['ns51.domaincontrol.com.', 'ns52.domaincontrol.com.'], guides)).toBe('godaddy');
    expect(detectHost(['DNS1.registrar-servers.com'], guides)).toBe('namecheap');
  });

  it('says so when no guide knows them', () => {
    expect(detectHost(['ns1.example.net'], guides)).toBeNull();
  });
});
