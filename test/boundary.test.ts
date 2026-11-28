import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'dist']);
const TEXT = /\.(ts|tsx|json|md|css|html)$/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (SKIP.has(d.name)) return [];
    const p = join(dir, d.name);
    return d.isDirectory() ? files(p) : [p];
  });
}

describe('the project stands alone', () => {
  it('imports only its own files, zod, react and node built-ins from src', () => {
    const allowed = /^(\.{1,2}\/|zod$|react$|react\/|node:)/;

    for (const f of files(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f))) {
      const source = readFileSync(f, 'utf8');
      for (const m of source.matchAll(/from '([^']+)'/g)) {
        expect(m[1], `${relative(ROOT, f)} imports ${m[1]}`).toMatch(allowed);
      }
    }
  });

  it('names no product that uses it', () => {
    // The products that consume this package are named here and nowhere else.
    const consumers = /\bkordo\b|clawmark/i;

    for (const f of files(ROOT).filter((f) => TEXT.test(f) && !f.endsWith('boundary.test.ts'))) {
      expect(consumers.test(readFileSync(f, 'utf8')), relative(ROOT, f)).toBe(false);
    }
  });
});
