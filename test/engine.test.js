import assert from 'node:assert/strict';
import test from 'node:test';
import * as cad from 'replicad';
import { unzipSync, strFromU8 } from 'fflate';
import { startKernel } from '../src/node.js';
import { buildModel, inspect, meshPart, openEdges, resolveParams, weld } from '../src/kernel.js';
import { to3MF, toSTEP, toSTL } from '../src/export.js';

await startKernel();
const [gears, rack] = await Promise.all([import('../examples/gears.js'), import('../examples/phone-rack.js')]);
const volume = (built) => built.parts.reduce((s, p) => s + cad.measureVolume(p.shape), 0);
const box = (x = 10, at = 0) => cad.makeBaseBox(x, 10, 10).translate([at, 0, 0]);

test('STL holds the same volume as the solid', () => {
  const built = buildModel(gears), b = toSTL(built), v = new DataView(b.buffer), n = v.getUint32(80, true);
  assert.equal(b.length, 84 + n * 50);
  let six = 0;
  for (let i = 0; i < n; i++) {
    const [a, b1, c] = [0, 1, 2].map((k) => [0, 4, 8].map((o) => v.getFloat32(84 + i * 50 + 12 + k * 12 + o, true)));
    six += a[0] * (b1[1] * c[2] - b1[2] * c[1]) - a[1] * (b1[0] * c[2] - b1[2] * c[0]) + a[2] * (b1[0] * c[1] - b1[1] * c[0]);
  }
  assert.ok(Math.abs(six / 6 / volume(built) - 1) < 5e-3);
});

test('3MF lists every part, closed and named', () => {
  const built = buildModel({ build: () => [{ name: 'A & B', shape: box() }, { name: 'two', shape: box(10, 20) }] });
  const xml = strFromU8(unzipSync(to3MF(built))['3D/3dmodel.model']);
  assert.match(xml, /name="A &amp; B"/); assert.equal(xml.match(/<object /g).length, 2); assert.equal(xml.match(/<item /g).length, 2);
  for (const p of built.parts) assert.equal(openEdges(weld(meshPart(p))), 0);
});

test('STEP comes back with the same volume', async () => {
  const built = buildModel(rack), back = await cad.importSTEP(new Blob([await toSTEP(built)]));
  assert.ok(Math.abs(cad.measureVolume(back) / volume(built) - 1) < 1e-3);
});

test('a failed step names the call and says what to do', () => {
  const two = { build: () => { const a = box(); a.fuse(box(10, 5)); a.translate([1, 0, 0]); return [{ shape: a.translate([1, 0, 0]) }]; } };
  assert.throws(() => buildModel(two), /failed: this shape was already used up.*clone/);
  assert.throws(() => buildModel({ build: ({ cad: c }) => [{ shape: c.makeBaseBox(10, 10, 10).fillet(40) }] }), /fillet\(40\) failed: no edge can take this size/);
});

test('broken models are reported, not passed', () => {
  const clash = inspect(buildModel({ build: () => [{ name: 'a', shape: box() }, { name: 'b', shape: box(10, 8) }] }));
  assert.match(clash.problems.join(), /"a" and "b" overlap by 200 mm³/);
  assert.match(inspect(buildModel({ build: () => ({ name: 'long', shape: box(300) }) })).problems.join(), /does not fit/);
  const crash = { build: () => [{ name: 'a', shape: box() }, { name: 'b', shape: box(10, 30) }], motion: { pose: (t) => ({ b: { move: [-60 * t, 0, 0] } }) } };
  assert.equal(inspect(buildModel(crash)).problems.length, 0); assert.ok(inspect(buildModel(crash), { motionSteps: 6 }).problems.length > 0);
  assert.throws(() => resolveParams({ params: { w: { value: 5, max: 9 } } }, { w: 10 }), /above its maximum/);
  assert.throws(() => resolveParams({ params: { w: { value: 5 } } }, { x: 1 }), /Unknown parameter/);
  assert.throws(() => buildModel({ build: () => [{ name: 'a', shape: box() }, { name: 'a', shape: box() }] }), /both named/);
});
