import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRAISE, praiseAt } from '../js/praise.js';

test('every praise line comes up once before any repeats, with the piece count filled in', () => {
  const seen = new Set();
  for (let i = 0; i < PRAISE.length; i++) {
    const p = praiseAt(i, 99);
    assert.ok(!p.small.includes('{n}'));
    seen.add(p.big + p.small);
  }
  assert.equal(seen.size, PRAISE.length);
  assert.ok(PRAISE.some(([, s]) => s.includes('{n}')));
  assert.ok(praiseAt(0, 99).small.length > 0);
});
