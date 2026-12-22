#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const HELP = `lepka-cad: 3D parts written as code

  lepka-cad build  model.js [--set key=value …] [--picture out.png] [--at 0.25] [--no-motion] [--json]
             build, check and draw the model; exit code 1 if anything is wrong
  lepka-cad export model.js [--format stl,3mf,step] [--out dir] [--split] [--set key=value …]
  lepka-cad serve  model.js [--port 4173]     live page that reloads whenever the file is saved
  lepka-cad site   [--out dist]               static demo site with every model in examples/

  --bed 220x220x250   printer size in mm`;

const { values: o, positionals: [cmd, file] } = parseArgs({ allowPositionals: true, options: {
  set: { type: 'string', multiple: true, default: [] }, picture: { type: 'string' }, at: { type: 'string' }, json: { type: 'boolean' },
  'no-motion': { type: 'boolean' }, format: { type: 'string', default: 'stl,3mf,step' }, out: { type: 'string' }, split: { type: 'boolean' },
  port: { type: 'string', default: '4173' }, bed: { type: 'string', default: '220x220x250' }, help: { type: 'boolean', short: 'h' } } });

async function open() {
  if (!file) throw new Error('Give the path of a model file');
  const [{ startKernel, loadModel }, kernel] = await Promise.all([import('../src/node.js'), import('../src/kernel.js')]);
  await startKernel();
  const model = await loadModel(path.resolve(file)), overrides = {};
  for (const s of o.set) {
    const i = s.indexOf('='), k = s.slice(0, i), v = s.slice(i + 1);
    if (i < 1) throw new Error(`--set needs key=value, got "${s}"`);
    overrides[k] = typeof model.params?.[k]?.value === 'boolean' ? v === 'true' : v;
  }
  return { ...kernel, built: kernel.buildModel(model, overrides) };
}

async function build() {
  const t0 = performance.now(), { built, inspect, meshPart } = await open();
  const bed = o.bed.split('x').map(Number);
  if (bed.length !== 3 || bed.some((x) => !(x > 0))) throw new Error('--bed needs three sizes, like 220x220x250');
  const report = inspect(built, { bed, motionSteps: o['no-motion'] ? 0 : 6 });
  if (o.picture) {
    const { picture } = await import('../src/picture.js');
    const pose = o.at !== undefined && built.motion ? built.motion.pose(Number(o.at), built.params) : null;
    await mkdir(path.dirname(path.resolve(o.picture)), { recursive: true });
    await writeFile(o.picture, picture(built.parts.map((p) => meshPart(p)), { pose }));
  }
  if (o.json) console.log(JSON.stringify(report, null, 1));
  else {
    console.log(`${report.title}  ${Object.entries(report.params).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    for (const p of report.parts) console.log(`  ${p.name}: ${p.size.join(' × ')} mm, ${p.cm3} cm³${p.gramsSolid ? `, ${p.gramsSolid} g if solid ${p.material}` : ''}`);
    for (const n of report.notes) console.log(`  note: ${n}`);
    for (const n of report.problems) console.log(`  PROBLEM: ${n}`);
    if (report.motionChecked === false) console.log('  note: the motion was not checked for collisions');
    console.log(`${report.problems.length ? 'FAILED' : 'OK'} in ${((performance.now() - t0) / 1000).toFixed(1)} s${o.picture ? `, picture: ${path.resolve(o.picture)}` : ''}`);
  }
  if (report.problems.length) process.exitCode = 1;
}

async function exportFiles() {
  const { built } = await open(), { exporters } = await import('../src/export.js'), dir = path.resolve(o.out ?? 'out');
  const name = path.basename(file).replace(/\.m?js$/, ''), safe = (s) => s.replace(/[^\p{L}\p{N}]+/gu, '-');
  await mkdir(dir, { recursive: true });
  for (const f of o.format.split(',')) {
    if (!exporters[f]) throw new Error(`Unknown format "${f}". Known: ${Object.keys(exporters).join(', ')}`);
    for (const [suffix, b] of o.split ? built.parts.map((p) => [`-${safe(p.name)}`, { ...built, parts: [p] }]) : [['', built]]) {
      const to = path.join(dir, `${name}${suffix}.${f}`), data = await exporters[f](b);
      await writeFile(to, data);
      console.log(`${to}  ${(data.length / 1024).toFixed(0)} KB`);
    }
  }
}

const commands = { build, export: exportFiles,
  serve: async () => (await import('../src/server.js')).serve(file, Number(o.port)),
  site: async () => (await import('../src/server.js')).site(path.resolve(o.out ?? 'dist')) };

if (o.help || !commands[cmd]) { console.log(HELP); process.exitCode = o.help ? 0 : 2; }
else await commands[cmd]().catch((e) => { console.error(`ERROR: ${e?.message ?? `the geometry kernel failed (${e})`}`); process.exitCode = 1; });
