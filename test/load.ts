import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGuide, type Guide } from '../src/index.ts';

/** The guides folder. */
export const GUIDES_DIR = join(import.meta.dirname, '..', 'guides');

/** Every host's folder name. */
export function hostIds(): string[] {
  return readdirSync(GUIDES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

/** A host's guide, parsed. */
export function loadGuide(id: string): Guide {
  return parseGuide(JSON.parse(readFileSync(join(GUIDES_DIR, id, 'guide.json'), 'utf8')));
}
