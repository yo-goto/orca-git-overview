import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const OXLINT = join(ROOT, 'node_modules', '.bin', 'oxlint');

type Diagnostic = { readonly code: string; readonly labels: readonly { readonly span: { readonly line: number } }[] };

// Lines where `rule` reports, one line per case in `source`.
const reportedLines = (rule: string, source: string): number[] => {
  const dir = mkdtempSync(join(tmpdir(), 'lint-rules-'));
  try {
    const config = join(dir, '.oxlintrc.json');
    writeFileSync(
      config,
      JSON.stringify({ jsPlugins: [join(ROOT, 'tools/oxlint/local.mjs')], rules: { [`local/${rule}`]: 'error' } }),
    );
    writeFileSync(join(dir, 'case.ts'), source);
    const run = (): string => {
      try {
        return execFileSync(OXLINT, ['-c', config, '--disable-nested-config', '-f', 'json', dir], { encoding: 'utf8' });
      } catch (e) {
        if (e instanceof Error && 'stdout' in e && typeof e.stdout === 'string') return e.stdout;
        throw e;
      }
    };
    const out = JSON.parse(run()) as { diagnostics: Diagnostic[] };
    return out.diagnostics
      .filter((d) => d.code === `local(${rule})`)
      .flatMap((d) => d.labels.map((l) => l.span.line))
      .sort((a, b) => a - b);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('no-inline-param-type flags object types written in a parameter', () => {
  const source = [
    'type A = { readonly a: string };',
    'export const plain = (p: { readonly x: number }): number => p.x;',
    'export const both = (p: A & { readonly x: number }): number => p.x;',
    'export const either = (p: { readonly x: number } | undefined): number => p?.x ?? 0;',
    'export const destructured = ({ x }: { readonly x: number }): number => x;',
    'export const fallback = (p: { readonly x: number } = { x: 1 }): number => p.x;',
    'export function declared(p: { readonly x: number }): number { return p.x; }',
    'export const handler = (f: (p: { readonly x: number }) => void): void => f({ x: 1 });',
    'export const nested = (p: { readonly inner: { readonly x: number } }): number => p.inner.x;',
  ].join('\n');
  assert.deepEqual(reportedLines('no-inline-param-type', source), [2, 3, 4, 5, 6, 7, 8, 9]);
});

test('no-inline-param-type allows named types, callbacks, return types and local types', () => {
  const source = [
    'type Point = { readonly x: number };',
    'export const named = (p: Point): number => p.x;',
    'export const xs = [{ x: 1 }].map((p: { readonly x: number }) => p.x);',
    'export const made = new Promise((resolve: (v: { readonly x: number }) => void) => resolve({ x: 1 }));',
    'export const returned = (x: number): { readonly x: number } => ({ x });',
    'export const local = (x: number): number => { const p: { readonly x: number } = { x }; return p.x; };',
    'export const generic = <T extends { readonly x: number }>(p: T): number => p.x;',
    'export type Fn = (p: { readonly x: number }) => void;',
  ].join('\n');
  assert.deepEqual(reportedLines('no-inline-param-type', source), []);
});
