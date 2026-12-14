import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

import manifest from '../../orca-plugin.json' with { type: 'json' };
import {
  coverSvg,
  iconSvg,
  layoutProblems,
  pngSize,
  readStamp,
  stampOf,
  tabIconSvg,
  withStamp,
} from '../../tools/brand/brand';
import { SHOTS, shotHtml } from '../../tools/brand/shots';

import { pixelsOf } from './png-pixels';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const png = read(manifest.cover.path);
const canvas = { width: 1600, height: 1000 };
const box = (name: string, x: number, y: number) => ({ name, x, y, width: 100, height: 50 });

test('the cover is 16:10 and at least 800x500', () => {
  const { width, height } = pngSize(png);
  assert.equal(width * 10, height * 16);
  assert.ok(width >= 800 && height >= 500);
});

test('the committed images were rendered from the current source and manifest name', () => {
  for (const [path, svg] of [
    [manifest.cover.path, coverSvg(manifest.name)],
    [manifest.icon, iconSvg()],
    [manifest.contributes.customEditors[0]?.icon ?? '', tabIconSvg()],
  ] as const)
    assert.equal(readStamp(read(path)), stampOf(svg), `${path}: run node tools/brand/render.mjs`);
});

test('the manifest lists the screenshots, at most six, each with an alt text and a caption', () => {
  assert.deepEqual(
    manifest.screenshots.map((s) => s.path),
    SHOTS.map((s) => s.path),
  );
  assert.ok(manifest.screenshots.length <= 6);
  for (const { path, alt, caption } of manifest.screenshots) assert.ok(alt && caption, path);
});

test('the screenshots are at least 1280x800', () => {
  for (const { path } of manifest.screenshots) {
    const { width, height } = pngSize(read(path));
    assert.ok(width >= 1280 && height >= 800, `${path}: ${width}x${height}`);
  }
});

// A change of the panel does not fail this: only the headline and the layout are part of the stamp.
test('the screenshots were rendered from the current headlines and layout', () => {
  for (const shot of SHOTS)
    assert.equal(
      readStamp(read(shot.path)),
      stampOf(shotHtml(shot)),
      `${shot.path}: run node tools/brand/screenshots.mjs`,
    );
});

test('the icons keep their sizes', () => {
  assert.deepEqual(pngSize(read(manifest.icon)), { width: 512, height: 512 });
  assert.deepEqual(pngSize(read(manifest.contributes.customEditors[0]?.icon ?? '')), { width: 128, height: 128 });
});

const AMBER = [255, 176, 32, 255];
const NAVY = [29, 35, 64, 255];
const PALE_AMBER = [255, 217, 138, 255];
const WHITE = [255, 255, 255, 255];
const near = (actual: number[], expected: number[], where: string) =>
  assert.ok(
    expected.every((v, i) => Math.abs((actual[i] ?? -99) - v) <= 4),
    `${where}: ${actual.join()} is not ${expected.join()}`,
  );

test('the icon draws the star on the front card', () => {
  const at = pixelsOf(read(manifest.icon));
  near(at(5, 5), AMBER, 'corner');
  near(at(90, 250), PALE_AMBER, 'back card');
  near(at(378, 203), NAVY, 'star');
  near(at(413, 135), WHITE, 'card above the star');
});

test('the tab icon has transparent corners and one upright card with a star', () => {
  const at = pixelsOf(read(manifest.contributes.customEditors[0]?.icon ?? ''));
  assert.equal(at(0, 0)[3], 0);
  near(at(20, 64), AMBER, 'left of the card');
  near(at(64, 64), NAVY, 'star');
  near(at(34, 24), WHITE, 'top left of the card');
  near(at(94, 24), WHITE, 'top right of the card');
});

test('the cover shows the plugin name as text', () => {
  assert.match(coverSvg('Repo Deck'), />Repo Deck<\/text>/);
  assert.match(coverSvg('A <b> & c'), />A &lt;b&gt; &amp; c<\/text>/);
});

test('a stamp survives a round trip and replaces the previous one', () => {
  const stamped = withStamp(withStamp(png, 'first'), 'second');
  assert.equal(readStamp(stamped), 'second');
  assert.deepEqual(pngSize(stamped), pngSize(png));
  assert.equal(stamped.length, withStamp(png, 'second').length);
});

test('boxes inside the canvas and apart from each other are fine', () => {
  assert.deepEqual(layoutProblems([box('a', 40, 40), box('b', 40, 200)], canvas), []);
});

test('a box too close to an edge is reported', () => {
  for (const [x, y] of [
    [10, 200],
    [1550, 200],
    [200, 10],
    [200, 980],
  ] as const)
    assert.deepEqual(layoutProblems([box('a', x, y)], canvas), ['a is outside the safe area']);
});

test('overlapping boxes are reported', () => {
  assert.deepEqual(layoutProblems([box('a', 100, 100), box('b', 150, 120)], canvas), ['a overlaps b']);
});

test('no boxes at all is a problem', () => {
  assert.deepEqual(layoutProblems([], canvas), ['nothing was measured']);
});
