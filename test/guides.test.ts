import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { placeholdersIn } from '../src/fill.ts';
import type { Guide, Step } from '../src/index.ts';
import { GUIDES_DIR, hostIds, loadGuide } from './load.ts';

/** Placeholders a step's text may use. */
const STEP_PLACEHOLDERS = new Set(['domain', 'name', 'value', 'type', 'typeLabel', 'priority']);

/** Placeholders an `open` step may use: there is no record yet. */
const OPEN_PLACEHOLDERS = new Set(['domain']);

/** A slot may also show what the list holds now, and the nameservers. */
const SLOT_PLACEHOLDER = /^(domain|name|value|type|typeLabel|priority|now:(type|value)|now:[^:]+:(type|value)|row:[^:]+:(type|value)|ns:\d)$/;

/** A JPEG's width and height, from its start-of-frame marker. */
function jpegSize(file: string): [number, number] {
  const b = readFileSync(file);
  let i = 2;

  while (i < b.length) {
    const marker = b[i + 1]!;
    const length = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + length;
  }

  throw new Error(`no size in ${file}`);
}

/** Every picture and loop file a step names. */
function filesOf(step: Step): string[] {
  const pictures = typeof step.picture === 'string' ? [step.picture] : Object.values(step.picture ?? {});
  return [...pictures, ...(step.loop ? [step.loop] : [])];
}

function allSteps(g: Guide): [string, Step][] {
  return Object.entries(g.guides).flatMap(([kind, steps]) => steps.map((s): [string, Step] => [kind, s]));
}

describe.each(hostIds())('guide %s', (id) => {
  const g = loadGuide(id);
  const dir = join(GUIDES_DIR, id, 'pictures');

  it('is filed under its own id', () => {
    expect(g.id).toBe(id);
  });

  it('has step ids unique within each guide', () => {
    for (const steps of Object.values(g.guides)) {
      const ids = steps.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('uses only placeholders it can fill', () => {
    for (const [kind, step] of allSteps(g)) {
      const allowed = kind === 'open' ? OPEN_PLACEHOLDERS : STEP_PLACEHOLDERS;
      for (const p of [...placeholdersIn(step.text), ...placeholdersIn(step.tip ?? '')]) {
        expect(allowed.has(p), `${kind}.${step.id} uses {${p}}`).toBe(true);
      }
    }

    for (const [file, info] of Object.entries(g.pictures)) {
      for (const slot of info.slots) {
        for (const p of placeholdersIn(slot.text)) expect(p, `${file}: {${p}}`).toMatch(SLOT_PLACEHOLDER);
      }
    }
  });

  if (g.status === 'text') {
    it('has no pictures, and says what to check', () => {
      expect(allSteps(g).flatMap(([, s]) => filesOf(s))).toEqual([]);
      expect(g.types).toEqual([]);
      expect(g.checked).toBeDefined();
    });
    return;
  }

  it('has every file it names, and names every file it has', () => {
    const named = new Set(allSteps(g).flatMap(([, s]) => filesOf(s)));
    for (const f of named) expect(existsSync(join(dir, f)), f).toBe(true);
    for (const f of named) if (f.endsWith('.jpg')) expect(g.pictures[f], `${f} has no entry in pictures`).toBeDefined();
    expect(readdirSync(dir).sort()).toEqual([...named].sort());
  });

  it('declares each picture at its real size', () => {
    for (const [file, info] of Object.entries(g.pictures)) {
      expect(jpegSize(join(dir, file)), file).toEqual(info.size);
    }
  });

  it('has a picture for every type it says it covers, wherever a step varies by type', () => {
    for (const [kind, step] of allSteps(g)) {
      if (!step.picture || typeof step.picture === 'string' || step.picture['*']) continue;
      const { when } = step;
      const types = typeof when === 'object' ? g.types.filter((t) => when.type.includes(t)) : g.types;
      for (const type of types) expect(step.picture[type], `${kind}.${step.id} has no picture for ${type}`).toBeDefined();
    }
  });
});
