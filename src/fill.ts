/** The fields a placeholder can name in a step's text. */
export type Field = 'domain' | 'name' | 'value' | 'type' | 'priority';

/** A piece of a step's text: plain words, or a value to show as a chip the reader types. */
export type Part = string | { field: Field; text: string };

/** The values placeholders resolve to, already in the host's words. */
export type Values = Partial<Record<Field, string>>;

const PLACEHOLDER = /\{(domain|name|value|typeLabel|type|priority)\}/g;

/** The field a placeholder shows: `{typeLabel}` and `{type}` are both the record's type. */
function fieldOf(key: string): Field {
  return key === 'typeLabel' ? 'type' : (key as Field);
}

/**
 * Splits a template into parts, each placeholder becoming a chip with its value. `{type}` and
 * `{typeLabel}` both show the type as the host names it.
 */
export function toParts(template: string, values: Values): Part[] {
  const parts: Part[] = [];
  let last = 0;

  for (const m of template.matchAll(PLACEHOLDER)) {
    if (m.index > last) parts.push(template.slice(last, m.index));
    const field = fieldOf(m[1]!);
    parts.push({ field, text: values[field] ?? '' });
    last = m.index + m[0].length;
  }

  if (last < template.length) parts.push(template.slice(last));
  return parts;
}

/** A template's text with its placeholders filled. */
export function fillText(template: string, values: Values): string {
  return toParts(template, values)
    .map((p) => (typeof p === 'string' ? p : p.text))
    .join('');
}

/** Every placeholder name a template uses, `now:` and `ns:` slots included. */
export function placeholdersIn(template: string): string[] {
  return [...template.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
}
