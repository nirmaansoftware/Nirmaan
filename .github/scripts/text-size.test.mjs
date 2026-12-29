// The stylesheet's floor: no font size below 0.8125rem (13px). Run by the
// website workflow: node --test .github/scripts/text-size.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const FLOOR = 0.8125;

// Every font, font-size or --fs-* declaration's smallest rem or px size, when
// under the floor. A clamp()'s first value is its smallest.
export function tooSmall(css) {
  const found = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, prop, value] of bare.matchAll(/(?<![-\w])(font(?:-size)?|--fs-[\w-]+)\s*:\s*([^;}]+)/g)) {
    const size = value.split('/')[0].match(/(\d*\.?\d+)(rem|px)/);
    if (size && Number(size[1]) / (size[2] === 'px' ? 16 : 1) < FLOOR) found.push(`${prop}: ${value.trim()}`);
  }
  return found;
}

test('a size under the floor is found', () => {
  assert.equal(tooSmall('a { font-size: 0.75rem } b { font: 700 12px/1.4 serif } :root { --fs-x: clamp(0.6rem, 2vw, 1rem); }').length, 3);
  assert.deepEqual(tooSmall('a { font-size: 0.8125rem; letter-spacing: 0.1em; padding: 0.5rem }'), []);
});

test('the website stylesheet has no size under 13px', () => {
  const css = readFileSync(new URL('../../website/src/static/styles.css', import.meta.url), 'utf8');
  assert.deepEqual(tooSmall(css), []);
});
