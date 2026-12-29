// The stylesheet's floor: no font size below 0.8125rem (13px). Run by the
// website workflow: node --test .github/scripts/text-size.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const FLOOR = 0.8125;

// The smallest size a value can give, in rem, from its rem and px lengths.
// clamp() starts at its first, min() at its smallest, max() at its largest.
function floorOf(value) {
  const lengths = [...value.matchAll(/(\d*\.?\d+)(rem|px)\b/gi)]
    .map(([, n, unit]) => Number(n) / (unit.toLowerCase() === 'px' ? 16 : 1));
  if (!lengths.length) return Infinity;
  if (/^\s*max\(/i.test(value)) return Math.max(...lengths);
  if (/^\s*min\(/i.test(value)) return Math.min(...lengths);
  return lengths[0];
}

// Every font, font-size or --fs-* declaration that can go under the floor.
export function tooSmall(css) {
  const found = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, prop, value] of bare.matchAll(/(?<![-\w])(font(?:-size)?|--fs-[\w-]+)\s*:\s*([^;}]+)/gi)) {
    // In the font shorthand, the line height after "/" is not a size.
    if (floorOf(value.split('/')[0]) < FLOOR) found.push(`${prop}: ${value.trim()}`);
  }
  return found;
}

test('a size under the floor is found', () => {
  assert.equal(tooSmall('a { font-size: 0.75rem } b { font: 700 12px/1.4 serif } :root { --fs-x: clamp(0.6rem, 2vw, 1rem); }').length, 3);
  assert.equal(tooSmall('a { FONT-SIZE: 12PX } b { font-size: min(1rem, 12px) }').length, 2);
  assert.deepEqual(tooSmall('a { font-size: max(0.75rem, 1rem) }'), []);
  assert.deepEqual(tooSmall('a { font-size: 0.8125rem; letter-spacing: 0.1em; padding: 0.5rem }'), []);
});

test('the website stylesheet has no size under 13px', () => {
  const css = readFileSync(new URL('../../website/src/static/styles.css', import.meta.url), 'utf8');
  assert.deepEqual(tooSmall(css), []);
});
