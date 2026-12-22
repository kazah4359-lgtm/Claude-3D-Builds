import opencascade from 'replicad-opencascadejs';
import { setKernel, buildModel, meshPart, inspect } from '../src/kernel.js';
import { exporters } from '../src/export.js';

const ready = opencascade({ locateFile: () => new URL('replicad_single.wasm', self.location.href).href }).then(setKernel);
let model, built;

const jobs = {
  async load({ code }) {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    try { model = await import(url); } finally { URL.revokeObjectURL(url); }
    return { defs: JSON.parse(JSON.stringify(model.params ?? {})), title: model.title };
  },
  build({ params }) {
    built = buildModel(model, params);
    const p = built.params, m = built.motion;
    const motion = m && { label: m.label, seconds: (typeof m.seconds === 'function' ? m.seconds(p) : m.seconds) ?? 4 };
    return { meshes: built.parts.map((part) => meshPart(part)), motion, report: inspect(built) };
  },
  pose({ t }) { return built.motion.pose(t, built.params); },
  async export({ format }) { return exporters[format](built); },
};

// One job at a time: the geometry kernel is not reentrant.
let queue = ready;
self.onmessage = ({ data: { id, job, ...args } }) => {
  queue = queue.catch(() => {}).then(async () => {
    try { await ready; self.postMessage({ id, ok: await jobs[job](args) }); }
    catch (e) { self.postMessage({ id, error: e?.message ?? `The geometry kernel failed (${e})` }); }
  });
};
