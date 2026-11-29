import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from './label-fixtures.mjs';
import { parseLabel } from '../../js/scan/label-parser.js';

const near = (a, b, tol) => a != null && Math.abs(a - b) <= Math.max(tol, 0.03 * Math.abs(b));
export function check(fx, res) {
  const errs = [];
  for (const side of ['per100', 'serving']) for (const [k, v] of Object.entries(fx.exp[side] || {})) {
    const tol = side === 'per100' && !fx.exp.derived ? (k === 'kcal' ? 3 : 0.3) : (k === 'kcal' ? 3 : 0.3);
    if (!near(res[side][k], v, tol)) errs.push(`${side}.${k}: ${res[side][k]} != ${v}`);
  }
  if (fx.exp.serving_g !== undefined && fx.exp.serving_g !== null && res.serving_g !== fx.exp.serving_g) errs.push(`serving_g ${res.serving_g} != ${fx.exp.serving_g}`);
  if (fx.exp.spp && res.servings_per_pack !== fx.exp.spp) errs.push(`spp ${res.servings_per_pack} != ${fx.exp.spp}`);
  return errs;
}
test('hay al menos 40 fixtures de texto', () => assert.ok(FIXTURES.length >= 40, String(FIXTURES.length)));
for (const fx of FIXTURES) test(`parser: ${fx.id}`, () => {
  const res = parseLabel(fx.text);
  const errs = check(fx, res);
  assert.deepEqual(errs, [], `${fx.id}\n${JSON.stringify(res)}`);
});
