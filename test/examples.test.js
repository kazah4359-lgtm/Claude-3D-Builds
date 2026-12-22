import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir } from 'node:fs/promises';
import { startKernel } from '../src/node.js';
import { buildModel, inspect } from '../src/kernel.js';

await startKernel();
const files = (await readdir(new URL('../examples', import.meta.url))).filter((f) => f.endsWith('.js'));
const examples = await Promise.all(files.map(async (f) => [f, await import(`../examples/${f}`)]));

for (const [file, model] of examples) test(`${file}: sound at every parameter's minimum and maximum`, () => {
  assert.deepEqual(inspect(buildModel(model), { motionSteps: 6 }).problems, []);
  for (const [k, d] of Object.entries(model.params)) for (const v of [d.min, d.max]) {
    const bad = inspect(buildModel(model, { [k]: v }), { bed: [400, 400, 400] }).problems;
    assert.deepEqual(bad, [], `${k}=${v}`);
  }
});
