# dns-walkthrough

Show your customers exactly where to click at their DNS host, with pictures of the host's own
pages and their own values written in.

Your product needs records on a customer's domain: an address for their website, a CNAME for
`www`, a TXT record to verify it, MX records for email. Your customer is not technical. They
log in to GoDaddy or Namecheap and get lost. This package gives you:

- **Guides for each DNS host**: what each step looks like on that host's site, as pictures with
  the place to click highlighted, captured on real accounts.
- **The planner**: give it the records you need and what the domain has now, and it returns the
  steps in order: what to remove because it's in the way, what to change, what to add. Each step
  comes with its text, its picture, and the values to copy.
- **A React component** that draws a step's picture: the rest of the page dimmed, the place to
  act ringed, and your customer's own values written where their screen shows them.

```sh
npm install @yuvalt/dns-walkthrough
```

## What your customer sees

Each step shows the host's real page with the place to act ringed and the rest dimmed. The rows
show what *their* domain has now ("Parked", their nameservers), not someone else's example:

![A step at GoDaddy: the row to change ringed, with the customer's own records written in](docs/find-the-row.jpg)

When a step asks them to type something, the value is in the sentence, in a box with a Copy
button, and already written into the host's form in the picture, exactly where it goes:

![Changing a value at GoDaddy: the value to type, its Copy button, and the form with the value in place](docs/copy-the-value.jpg)

Your product keeps checking while they work, and the status turns green as each record
arrives:

![Progress: the domain itself is right, www is still being changed](docs/progress.jpg)

Each host speaks its own language: Namecheap edits rows in place and saves them with a green
tick, so its steps say exactly that:

![A step at Namecheap: the row being edited in place, with its green tick ringed](docs/namecheap.jpg)

These are from the [example](example/), which builds the whole walk-through on this package.
The package gives you the steps and the pictures; the page around them is yours.

## How it fits together

```ts
import { detectHost, parseGuide, plan } from '@yuvalt/dns-walkthrough';
import { lookup } from '@yuvalt/dns-walkthrough/node';
import godaddy from '@yuvalt/dns-walkthrough/guides/godaddy/guide.json' with { type: 'json' };
import namecheap from '@yuvalt/dns-walkthrough/guides/namecheap/guide.json' with { type: 'json' };
import squarespace from '@yuvalt/dns-walkthrough/guides/squarespace/guide.json' with { type: 'json' };

// The records your product needs.
const desired = [
  { id: 'apex', type: 'A', name: '@', value: '203.0.113.10' },
  { id: 'www', type: 'CNAME', name: 'www', value: 'sites.example.net' },
] as const;

// What the domain has now. A browser can't ask DNS this, so do it on your server.
const found = await lookup('harbourhair.com');

// Which host keeps the domain, and that host's guide.
const guides = [godaddy, namecheap, squarespace].map(parseGuide);
const host = detectHost(found.nameservers, guides);

// The steps, ready to show.
const walk = plan({
  domain: 'harbourhair.com',
  desired: [...desired],
  current: found.records,
  guide: guides.find((g) => g.id === host)!,
  nameservers: found.nameservers,
  assetBase: '/dns-guides', // where you serve the package's guides/ folder
});
```

`walk.steps` is plain JSON: send it to the browser. Each step has `text` (parts, with the values
to type marked so you can show them as chips), an optional `tip`, `values` to copy, an optional
`picture`, and `opens` (the host's page, on the first step).

```tsx
import { StepPicture } from '@yuvalt/dns-walkthrough/react';
import '@yuvalt/dns-walkthrough/style.css';

{step.picture && <StepPicture picture={step.picture} alt="Your DNS host's page, with the place to click highlighted" />}
```

`StepPicture` shows only the part of the host's page around what the step rings, so it can be
read on a phone; pass `crop={false}` for the whole page, as in a larger view. Theme it with the
custom properties at the top of `style.css`: `--dw-dim` (the shade over the rest of the page),
`--dw-mark` and `--dw-mark-edge` (the ring), `--dw-ignore`, `--dw-slot-ink`, `--dw-radius`.

Serve the package's `guides/` folder as static files under `assetBase`. The pictures change
when hosts change their sites, so serve the copy from the version you installed.

**Compute the plan once**, when your customer starts, and keep it while they work. To show
progress, call `compare(desired, current)` with fresh lookups: it says, per record, whether it's
right, wrong or missing, and what's in its way, without moving the steps under their feet.

The [example](example/) is the whole walk-through built this way: an intro, the steps, values
with Copy buttons, a floating card that stays above the host's tab (Document Picture-in-Picture
where the browser has it), and a status panel that keeps checking.

```sh
pnpm install
pnpm example
```

## What "in the way" means

A record you need can be blocked by what is already on its name. `replaces` on a desired record
says what it pushes aside; each type has a default:

| Type | Default | Pushes aside |
|---|---|---|
| `A`, `AAAA` | `address` | other A and AAAA records on the name |
| `CNAME` | `allOnName` | everything on the name |
| `MX` | `sameType` | other MX records on the name |
| `TXT`, `CAA` | `none` | nothing; added beside what is there |

A TXT record can say `replaces: { prefix: 'v=spf1' }`: a domain can have only one SPF record, so
the existing one is changed, not doubled. A CNAME already on a name is in the way of anything
else there.

## Hosts

| Host | Status | Pictures for |
|---|---|---|
| GoDaddy | captured | A, CNAME |
| Namecheap | captured | A, CNAME |
| Squarespace | text only, from its help articles | — |

Steps for a type without pictures are shown as text, and `plan()` reports it in `problems`.

## The guide format

`guides/<host>/guide.json`, checked by the schema in `src/schema.ts`:

- `nameservers`: endings of the host's nameservers, to recognise it.
- `recordsPage`: the page where a domain's records are changed (`{domain}` is filled in).
- `rules`: what the host calls the domain itself (`@`), whether names are relative or full, and
  whether it allows a CNAME on the domain itself.
- `types`: the record types its steps were checked for on a real account. A step with no
  capture yet (a TXT or MX record's edit form) is text alone, and `toCheck` says so.
- `typeLabels`, `fieldNames`: the host's own words ("A Record", "Host", "Data"), and
  `fieldNamesByType` where one type's form says otherwise (Namecheap's MX: "Mail Server").
- `shownAs`: values a lookup returns that the host's list shows differently (GoDaddy shows its
  parking addresses as "Parked").
- `pictures`: each picture's size, the day it was checked, and its `slots`.
- `guides`: four lists of steps. `open` (sign in, reach the records), `edit` (change a record),
  `add` and `remove`.

A **step** has an `id`, `text` and an optional `tip`, with placeholders: `{domain}`, `{name}`,
`{value}`, `{typeLabel}`, `{priority}`. It can also have:

- `picture`: a file name, or one per record type (`{ "A": "add-A.jpg", "*": "add.jpg" }`).
- `highlights`: rectangles as fractions of the picture, `[x, y, width, height]`. `kind` is `do`
  (click or fill this; the default), `row` (the row it is on) or `ignore` (leave this alone,
  with `label: "notThis"`). Highlights that depend on the record go under `byName` (which row:
  `@`, `www`, `*`) or `byType` (which form: `A`, `CNAME`, `*`).
- `loop`: a short silent video of the step.
- `values`: which values to offer to copy.
- `when`: `"typeDiffers"` for a step only needed when a record's type changes, or
  `{ "type": ["MX"] }` for a step only for some types.

### Pictures never show someone else's values

Every spot where your customer's page would show something different is blank in the picture:
their domain, the records in their list, the fields they type in. A `slot` says where to write
the real value, so the picture matches their screen. A slot's text may use:

- `{domain}`, `{name}`, `{value}`, `{typeLabel}`, `{priority}`: the record this step is about;
- `{now:type}`, `{now:value}`: what the list shows now on this step's record's name;
- `{now:@:type}`, `{now:www:value}`: the same, for a named row;
- `{row:@:type}`, `{row:www:value}`: a named row as this step sees it: the record it changes or
  removes when it acts on that name, otherwise what the list shows now. Use it for a list the
  reader picks a row from, so a name with two records shows the one to act on;
- `{ns:1}`, `{ns:2}`: the domain's nameservers;
- plain text for what is the same for everyone at that host.

A slot's `width`, a share of the picture's width, is the room its box has: a longer value, such
as a signing key, ends with "…" there, and the step's Copy row offers all of it.

## Adding a host

1. Read the host's own help articles about adding and editing records, and put them in the
   guide's `help`.
2. On a real account at the host, capture each step at 1400 pixels wide: the sign-in page, the
   way to the records, the list, and the add and edit forms for each type. Change nothing;
   cancel every form. Move the mouse pointer off the page.
3. Blank every value that would differ for someone else: the domain's name, the type and value
   of each record in the list, the fields to type in, and your account's name. Paint them in the
   background's colour, converting to RGB first (a JPEG's colour range turns white grey otherwise),
   and crop anything that isn't the host's page:

   ```sh
   ffmpeg -i capture.jpg -vf "format=rgb24,drawbox=x=460:y=200:w=72:h=34:color=0xFFFFFF:t=fill,crop=1400:686:0:0" -q:v 2 records.jpg
   ```

4. Write `guide.json`: measure the highlights and slots on the pictures, and give each picture
   its size and the day you checked it. A host written from its articles before anyone captured
   it has `"status": "text"`, no pictures, and `toCheck` listing what to confirm.
5. `pnpm test` checks the guide: the schema, that every picture exists at its declared size,
   that every placeholder can be filled, and that each covered type has its pictures.

A loop is made from the stills, so it carries no values either:

```sh
ffmpeg -loop 1 -t 2.2 -i records.jpg -loop 1 -t 2.6 -i add-CNAME.jpg \
  -filter_complex "[0][1]xfade=transition=fade:duration=0.5:offset=1.7,format=yuv420p" \
  -c:v libx264 -crf 24 -an -movflags +faststart add-record.mp4
```

### Keeping it current

A picture older than six months, or a step someone reports as wrong, is checked again on a real
account, and its date moves with it.

## Licence

MIT. The pictures show the hosts' own sites; see [NOTICE.md](NOTICE.md).
