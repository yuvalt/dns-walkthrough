import { z } from 'zod';

/** The record types a guide can walk someone through. */
export const RecordType = z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'CAA']);

/** One of `RecordType`'s values. */
export type RecordType = z.infer<typeof RecordType>;

/** A rectangle on a picture: `[x, y, width, height]`, each a fraction of the picture's size. */
const Rect = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)]);

/** A place on a picture to draw the reader's eye to, or away from. */
export const Highlight = z.object({
  /** Where it is on the picture. */
  rect: Rect,
  /** `do`: click or fill this. `row`: the row it is on. `ignore`: leave this alone. */
  kind: z.enum(['do', 'row', 'ignore']).default('do'),
  /** For `ignore`: the key of the label shown on it, translated by the renderer. */
  label: z.enum(['notThis']).optional(),
});

/** One of `Highlight`'s shapes, after defaults. */
export type Highlight = z.infer<typeof Highlight>;

/** Highlights that differ by the record a step is about: its name picks the row, its type the form. */
const KeyedHighlights = z.object({
  /** By the record's name (`@`, `www`); `*` for any other name. */
  byName: z.record(z.string(), z.array(Highlight)).optional(),
  /** By the record's type (`A`, `CNAME`); `*` for any other type. */
  byType: z.record(z.string(), z.array(Highlight)).optional(),
});

/** Where the renderer writes one of the reader's own values onto a picture. */
export const Slot = z.object({
  /** Where the text starts and its vertical middle, as fractions of the picture's size. */
  at: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
  /** The text, with placeholders (see the README's slot grammar). */
  text: z.string().min(1),
  /** Font size in pixels at the picture's own width. */
  size: z.number().positive().default(16),
  /** Font weight. */
  weight: z.number().int().optional(),
  /** Text colour as the host's page draws it there. */
  color: z.string().optional(),
  /** The room the text has, as a share of the picture's width: longer text ends with "…". */
  width: z.number().positive().max(1).optional(),
});

/** One of `Slot`'s shapes, after defaults. */
export type Slot = z.infer<typeof Slot>;

/** A picture's own facts: its size, when it was captured, and where values are written on it. */
export const PictureInfo = z.object({
  /** `[width, height]` in pixels. */
  size: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  /** The day it was captured or last checked on a real account (`YYYY-MM-DD`). */
  checked: z.iso.date(),
  /** Where the reader's own values are written. */
  slots: z.array(Slot).default([]),
});

/** A picture file name, or one per record type with `*` for any other type. */
const PictureRef = z.union([z.string(), z.record(z.string(), z.string())]);

/** One step: one line of text, and what helps the reader do it. */
export const Step = z.object({
  /** Stable within its guide; translations and analytics refer to it. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The instruction, with placeholders (`{name}`, `{value}`, `{typeLabel}`, `{domain}`, `{priority}`). */
  text: z.string().min(1),
  /** One more line, for what goes wrong most. */
  tip: z.string().optional(),
  /** The host's page at this step. */
  picture: PictureRef.optional(),
  /** A short silent video of the step, beside its picture. */
  loop: z.string().optional(),
  /** Where to look on the picture. */
  highlights: z.union([z.array(Highlight), KeyedHighlights]).optional(),
  /** The values this step asks the reader to type, shown with Copy buttons. */
  values: z.array(z.enum(['name', 'value', 'priority'])).optional(),
  /** Only for a record whose type must change, or only for some record types. */
  when: z.union([z.literal('typeDiffers'), z.object({ type: z.array(RecordType) })]).optional(),
  /** The step's button opens the host's records page. */
  opensRecordsPage: z.boolean().optional(),
});

/** One of `Step`'s shapes, after defaults. */
export type Step = z.infer<typeof Step>;

/** A value a lookup returns that the host's own list shows differently. */
const ShownAs = z.object({
  /** The record as a lookup sees it. */
  match: z.object({ type: z.string().optional(), value: z.string() }),
  /** What the host's list shows instead. */
  show: z.object({ type: z.string().optional(), value: z.string().optional() }),
});

/** Everything about one DNS host: how to recognise it, its rules, and its four guides. */
export const Guide = z.object({
  /** The version of this schema the file is written to. */
  schemaVersion: z.literal(1),
  /** Short, lowercase, stable: the folder's name. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The host's name as its customers know it. */
  name: z.string().min(1),
  /** Endings of the host's nameservers (`domaincontrol.com`), to tell a domain is kept there. */
  nameservers: z.array(z.string()),
  /** The page where a domain's records are changed, with `{domain}`, or its sign-in page. */
  recordsPage: z.url(),
  /** The host's own help articles: `default`, and one per record type where it has one. */
  help: z.object({ default: z.url() }).catchall(z.url()),
  /** `pictures`: captured on a real account. `text`: written from the host's articles only. */
  status: z.enum(['pictures', 'text']),
  /** For a text-only guide: the day it was written. Pictures carry their own dates. */
  checked: z.iso.date().optional(),
  /** What still has to be confirmed on a real account. */
  toCheck: z.array(z.string()).default([]),
  /** How the host wants names and values written. */
  rules: z.object({
    /** What the host calls the domain itself in its Name field: `@`, or nothing. */
    apexName: z.string().default('@'),
    /** `relative`: `www`. `fqdn`: `www.example.com`. */
    nameFormat: z.enum(['relative', 'fqdn']).default('relative'),
    /** Whether a CNAME can sit on the domain itself: no, or flattened by the host. */
    apexCname: z.union([z.literal(false), z.literal('flattened')]).default(false),
  }),
  /** The record types whose steps have pictures. Others get the text alone. */
  types: z.array(RecordType),
  /** What the host's list calls each type (`A Record`), where it differs from the type. */
  typeLabels: z.partialRecord(RecordType, z.string()).default({}),
  /** What the host's form calls the name, value and priority fields. */
  fieldNames: z.object({ name: z.string(), value: z.string(), priority: z.string().default('Priority') }),
  /** Where one type's form names a field otherwise (Namecheap's MX value is "Mail Server"). */
  fieldNamesByType: z
    .partialRecord(RecordType, z.object({ name: z.string(), value: z.string(), priority: z.string() }).partial())
    .default({}),
  /** Values a lookup returns that the host's list shows differently. */
  shownAs: z.array(ShownAs).default([]),
  /** Facts about the host's pages worth knowing, whatever the reader is doing. */
  notes: z.array(z.string()).default([]),
  /** Each picture's size, date and slots, by file name. */
  pictures: z.record(z.string(), PictureInfo).default({}),
  /** The four guides: reach the records, change one, add one, remove one. */
  guides: z.object({
    open: z.array(Step).min(1),
    edit: z.array(Step).min(1),
    add: z.array(Step).min(1),
    remove: z.array(Step).min(1),
  }),
});

/** A guide, parsed. */
export type Guide = z.infer<typeof Guide>;

/** A guide as written in its JSON file, before defaults. */
export type GuideInput = z.input<typeof Guide>;

/** Parses a guide's JSON, failing with Zod's message when it does not fit the schema. */
export function parseGuide(json: unknown): Guide {
  return Guide.parse(json);
}
