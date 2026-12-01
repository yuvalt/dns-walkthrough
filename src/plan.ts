import { compare, type RecordState } from './compare.ts';
import { fillText, toParts, type Field, type Part, type Values } from './fill.ts';
import { normalizeCurrent, type CurrentRecord, type DesiredRecord } from './records.ts';
import type { Guide, Highlight, RecordType, Step } from './schema.ts';

/** One change to make at the host. */
export interface Action {
  /** Unique within the plan. */
  id: string;
  /** Remove a record in the way, change one into the desired record, or add it. */
  kind: 'remove' | 'edit' | 'add';
  /** The desired record this action serves. */
  desiredId: string;
  /** For `edit` and `add`: the record as it must end up. For `remove`: the record to remove. */
  record: CurrentRecord;
  /** For `edit`: the record as it is now. */
  from?: CurrentRecord;
}

/** A picture ready to draw: where it is, its size, and what to draw on it. */
export interface PlannedPicture {
  /** Its address, under the caller's `assetBase`. */
  src: string;
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** The day it was captured or last checked (`YYYY-MM-DD`). */
  checked: string;
  /** Where to draw the reader's eye. */
  highlights: Highlight[];
  /** The reader's own values to write on it, already filled. */
  slots: { at: [number, number]; text: string; size: number; weight?: number; color?: string }[];
}

/** A value the reader types, shown with a Copy button. */
export interface StepValue {
  /** Which field of the host's form it goes in. */
  field: 'name' | 'value' | 'priority';
  /** That field's name on the host's form ("Host", "Data"). */
  label: string;
  /** What to type. */
  copy: string;
}

/** One step, filled for this domain and record. */
export interface PlannedStep {
  /** Unique within the plan: the action's id (or `open`) and the guide step's id. */
  id: string;
  /** Which of the host's guides it comes from. */
  guide: 'open' | 'remove' | 'edit' | 'add';
  /** The action it belongs to; none for the `open` steps. */
  actionId?: string;
  /** The instruction, as parts. */
  text: Part[];
  /** One more line, as parts. */
  tip?: Part[];
  /** The host's page at this step. */
  picture?: PlannedPicture;
  /** A short silent video of the step. */
  loop?: string;
  /** The host's page this step's button opens. */
  opens?: string;
  /** The values this step asks the reader to type. */
  values: StepValue[];
}

/** Something about a desired record the guide cannot walk through. */
export interface Problem {
  /** The desired record. */
  desiredId: string;
  /**
   * `apexCnameUnsupported`: a CNAME on the domain itself, which the host does not allow.
   * `typeNotCovered`: the guide has no pictures for this type, so its steps are text only.
   * `textOnly`: the whole guide is text only, written before anyone captured the host.
   */
  code: 'apexCnameUnsupported' | 'typeNotCovered' | 'textOnly';
}

/** The walk-through for one domain at one host. */
export interface Plan {
  /** The host. */
  host: { id: string; name: string; status: Guide['status']; help: Guide['help']; notes: string[] };
  /** Where each desired record stands now. */
  states: RecordState[];
  /** The changes to make, in order. */
  actions: Action[];
  /** The steps to show, in order. Empty when nothing needs changing. */
  steps: PlannedStep[];
  /** What the guide cannot walk through. */
  problems: Problem[];
}

/** What `plan` needs. */
export interface PlanInput {
  /** The domain (`harbourhair.com`). */
  domain: string;
  /** The records the product needs. */
  desired: DesiredRecord[];
  /** What the domain has now, on the names in `desired` at least. */
  current: CurrentRecord[];
  /** The host's guide. */
  guide: Guide;
  /** The domain's nameservers, for pictures that show them. */
  nameservers?: string[];
  /** Where the guides' files are served from: `${assetBase}/${guide.id}/pictures/…`. */
  assetBase: string;
}

/** The types a list picture's `{now:…}` slots show first, the way a records list puts them. */
const SHOWN_FIRST = ['A', 'CNAME', 'AAAA', 'URL'];

/**
 * Turns the records a product needs, and what the domain has now, into the steps to follow at
 * its DNS host. Pure: compute it once when the reader starts, and keep it while they work.
 */
export function plan(input: PlanInput): Plan {
  const { guide, domain } = input;
  const current = input.current.map((r) => normalizeCurrent(r, domain));
  const states = compare(input.desired, current);
  const actions = actionsFor(input.desired, states);
  const problems = problemsFor(input.desired, guide);

  const steps: PlannedStep[] = [];
  const ctx: Ctx = { input, current };

  // Getting to the records page comes first, once, when anything needs doing.
  if (actions.length > 0) {
    for (const st of guide.guides.open) steps.push(planStep(ctx, st, 'open', undefined));
  }

  for (const action of actions) {
    for (const st of guide.guides[action.kind]) {
      if (!applies(st, action)) continue;
      steps.push(planStep(ctx, st, action.kind, action));
    }
  }

  return {
    host: { id: guide.id, name: guide.name, status: guide.status, help: guide.help, notes: guide.notes },
    states,
    actions,
    steps,
    problems,
  };
}

/** For each desired record in order: what is in its way goes first, then it is changed or added. */
function actionsFor(desired: DesiredRecord[], states: RecordState[]): Action[] {
  const actions: Action[] = [];

  desired.forEach((d, i) => {
    const s = states[i]!;
    s.inTheWay.forEach((r, j) => actions.push({ id: `${d.id}-remove-${j + 1}`, kind: 'remove', desiredId: d.id, record: r }));
    const target: CurrentRecord = { type: d.type, name: d.name, value: d.value, ...(d.priority !== undefined ? { priority: d.priority } : {}) };
    if (s.state === 'wrong') actions.push({ id: `${d.id}-edit`, kind: 'edit', desiredId: d.id, record: target, from: s.now! });
    if (s.state === 'missing') actions.push({ id: `${d.id}-add`, kind: 'add', desiredId: d.id, record: target });
  });

  return actions;
}

function problemsFor(desired: DesiredRecord[], guide: Guide): Problem[] {
  const problems: Problem[] = [];

  for (const d of desired) {
    if (d.type === 'CNAME' && d.name === '@' && guide.rules.apexCname === false) problems.push({ desiredId: d.id, code: 'apexCnameUnsupported' });
    if (guide.status === 'text') problems.push({ desiredId: d.id, code: 'textOnly' });
    else if (!guide.types.includes(d.type)) problems.push({ desiredId: d.id, code: 'typeNotCovered' });
  }

  return problems;
}

/** Whether a guide step belongs in this action's walk-through. */
function applies(st: Step, action: Action): boolean {
  if (!st.when) return true;
  if (st.when === 'typeDiffers') return action.kind === 'edit' && action.from!.type !== action.record.type;
  return st.when.type.includes(action.record.type as RecordType);
}

interface Ctx {
  input: PlanInput;
  current: CurrentRecord[];
}

/** The name as the host's Name field wants it. */
function hostName(name: string, ctx: Ctx): string {
  const { rules } = ctx.input.guide;
  if (rules.nameFormat === 'fqdn') return name === '@' ? ctx.input.domain : `${name}.${ctx.input.domain}`;
  return name === '@' ? rules.apexName : name;
}

/** A type as the host's list names it. */
function typeLabel(type: string, guide: Guide): string {
  return guide.typeLabels[type as RecordType] ?? type;
}

/**
 * A current record as the host's list shows it: its own names for some values and types, and a
 * name pointing at the domain itself written as the host writes the domain itself.
 */
function shown(r: CurrentRecord, ctx: Ctx): { type: string; value: string } {
  const { guide, domain } = ctx.input;
  const rule = guide.shownAs.find((s) => s.match.value === r.value && (!s.match.type || s.match.type === r.type));
  const type = rule?.show.type ?? typeLabel(r.type, guide);
  const value = rule?.show.value ?? (r.type === 'CNAME' && r.value === domain.toLowerCase() ? guide.rules.apexName || domain : r.value);
  return { type, value };
}

function valuesFor(action: Action | undefined, ctx: Ctx): Values {
  const v: Values = { domain: ctx.input.domain };
  if (!action) return v;
  v.name = hostName(action.record.name, ctx);
  v.value = action.record.value;
  v.type = typeLabel(action.record.type, ctx.input.guide);
  if (action.record.priority !== undefined) v.priority = String(action.record.priority);
  return v;
}

function planStep(ctx: Ctx, st: Step, guideName: PlannedStep['guide'], action: Action | undefined): PlannedStep {
  const { guide } = ctx.input;
  const values = valuesFor(action, ctx);

  const step: PlannedStep = {
    id: `${action?.id ?? 'open'}.${st.id}`,
    guide: guideName,
    text: toParts(st.text, values),
    values: (st.values ?? []).flatMap((field): StepValue[] => {
      const copy = values[field as Field];
      if (copy === undefined) return [];
      const byType = action ? guide.fieldNamesByType[action.record.type as RecordType] : undefined;
      return [{ field, label: byType?.[field] ?? guide.fieldNames[field], copy }];
    }),
  };

  if (action) step.actionId = action.id;
  if (st.tip) step.tip = toParts(st.tip, values);
  if (st.opensRecordsPage) step.opens = guide.recordsPage.replace('{domain}', encodeURIComponent(ctx.input.domain));

  const picture = pictureFor(st, action, values, ctx);
  if (picture) step.picture = picture;
  if (picture && st.loop) step.loop = `${base(ctx)}/${st.loop}`;

  return step;
}

function base(ctx: Ctx): string {
  return `${ctx.input.assetBase.replace(/\/$/, '')}/${ctx.input.guide.id}/pictures`;
}

/** The step's picture for this record's type, with its highlights and slots resolved. */
function pictureFor(st: Step, action: Action | undefined, values: Values, ctx: Ctx): PlannedPicture | undefined {
  if (!st.picture) return undefined;

  const type = action?.record.type ?? '';
  const file = typeof st.picture === 'string' ? st.picture : (st.picture[type] ?? st.picture['*']);
  if (!file) return undefined;

  const info = ctx.input.guide.pictures[file];
  if (!info) return undefined;

  return {
    src: `${base(ctx)}/${file}`,
    width: info.size[0],
    height: info.size[1],
    checked: info.checked,
    highlights: highlightsFor(st, action),
    slots: info.slots.flatMap((sl) => {
      const full = slotText(sl.text, action, values, ctx);
      if (!full) return [];
      const text = sl.width ? fitted(full, sl.width * info.size[0], sl.size) : full;
      return [{ at: sl.at, text, size: sl.size, ...(sl.weight ? { weight: sl.weight } : {}), ...(sl.color ? { color: sl.color } : {}) }];
    }),
  };
}

/**
 * Text cut to the room it has, ending with "…". The width of a character is guessed at 0.6 of
 * the font size, wide enough for the hosts' sans-serif fonts, so a cut value never runs over.
 */
function fitted(text: string, room: number, size: number): string {
  const most = Math.floor(room / (size * 0.6));
  return text.length <= most ? text : `${text.slice(0, Math.max(most - 1, 1))}…`;
}

function highlightsFor(st: Step, action: Action | undefined): Highlight[] {
  const h = st.highlights;
  if (!h) return [];
  if (Array.isArray(h)) return h;

  const name = action?.record.name ?? '';
  const type = action?.record.type ?? '';
  const byName = h.byName ? (h.byName[name] ?? h.byName['*'] ?? []) : [];
  const byType = h.byType ? (h.byType[type] ?? h.byType['*'] ?? []) : [];
  return [...byName, ...byType];
}

/**
 * A slot's text: the reader's values, what their list shows now, the row the step acts on, or
 * their nameservers.
 */
function slotText(template: string, action: Action | undefined, values: Values, ctx: Ctx): string {
  const ns = ctx.input.nameservers ?? [];

  // What the list shows first on a name: the type a host lists first, else any.
  const now = (on: string | undefined): CurrentRecord | undefined =>
    SHOWN_FIRST.map((t) => ctx.current.find((c) => c.name === on && c.type === t)).find(Boolean) ??
    ctx.current.find((c) => c.name === on);

  // The row this step acts on, when it is on that name: the record being changed or removed.
  const acted = (on: string): CurrentRecord | undefined => {
    if (!action || action.record.name !== on) return undefined;
    if (action.kind === 'edit') return action.from;
    return action.kind === 'remove' ? action.record : undefined;
  };

  const filled = template
    .replace(/\{now:(?:([^:}]+):)?(type|value)\}/g, (_, name: string | undefined, k: 'type' | 'value') => {
      const r = now(name ?? action?.record.name);
      return r ? shown(r, ctx)[k] : '';
    })
    .replace(/\{row:([^:}]+):(type|value)\}/g, (_, name: string, k: 'type' | 'value') => {
      const r = acted(name) ?? now(name);
      return r ? shown(r, ctx)[k] : '';
    })
    .replace(/\{ns:(\d)\}/g, (_, n: string) => ns[Number(n) - 1] ?? '');

  return fillText(filled, values);
}
