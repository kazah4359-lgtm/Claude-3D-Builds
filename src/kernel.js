// The engine itself. Runs unchanged in Node and in a browser worker.
// A model is a JS module: { title, params, build({ cad, p }), motion? }. Units are mm, Z is up.
import { cad, locate } from './explain.js';

export const setKernel = (oc) => cad.setOC(oc);

const COLORS = ['#e8713c', '#3f7fbf', '#e9c46a', '#5fa777', '#b07cc6', '#8d99a6'];

export function resolveParams(model, overrides = {}) {
  const defs = model.params ?? {};
  for (const k of Object.keys(overrides)) if (!(k in defs)) throw new Error(`Unknown parameter "${k}". Known: ${Object.keys(defs).join(', ') || 'none'}`);
  const p = {};
  for (const [k, d] of Object.entries(defs)) {
    let v = overrides[k] ?? d.value;
    if (typeof d.value === 'number') {
      v = Number(v);
      if (!Number.isFinite(v)) throw new Error(`Parameter "${k}" must be a number`);
      if (d.min !== undefined && v < d.min) throw new Error(`Parameter "${k}" = ${v} is below its minimum ${d.min}`);
      if (d.max !== undefined && v > d.max) throw new Error(`Parameter "${k}" = ${v} is above its maximum ${d.max}`);
    }
    p[k] = v;
  }
  return p;
}

export function buildModel(model, overrides = {}) {
  if (typeof model?.build !== 'function') throw new Error('The model must export a build({ cad, p }) function');
  const p = resolveParams(model, overrides);
  let list;
  try { list = [model.build({ cad, p })].flat(); } catch (e) { throw locate(e); }
  if (!list.length) throw new Error('build() returned no parts');
  const names = new Set();
  const parts = list.map((part, i) => {
    const { name = `part ${i + 1}`, shape, color = COLORS[i % COLORS.length], ...rest } = part ?? {};
    if (typeof shape?.mesh !== 'function') throw new Error(`Part "${name}" has no solid in "shape"`);
    if (names.has(name)) throw new Error(`Two parts are both named "${name}"`);
    names.add(name);
    return { name, label: rest.label ?? name, shape, color, material: rest.material ?? 'PLA', print: rest.print ?? {} };
  });
  return { title: model.title?.en ?? model.title ?? 'Untitled', params: p, parts, motion: model.motion ?? null };
}

export function meshPart(part, tolerance = 0.05, angularTolerance = 0.2) {
  const m = part.shape.mesh({ tolerance, angularTolerance });
  const e = part.shape.meshEdges({ tolerance, angularTolerance });
  return {
    name: part.name, color: part.color, material: part.material,
    vertices: Float32Array.from(m.vertices), normals: Float32Array.from(m.normals),
    triangles: Uint32Array.from(m.triangles), faceGroups: m.faceGroups, edges: Float32Array.from(e.lines),
  };
}

// Joins the vertices that neighbouring faces share, which the kernel leaves doubled.
export function weld(mesh) {
  const ids = new Map(), map = new Uint32Array(mesh.vertices.length / 3), pts = [];
  for (let i = 0; i < map.length; i++) {
    const v = [0, 1, 2].map((k) => mesh.vertices[i * 3 + k]);
    const key = v.map((x) => Math.round(x * 1e4)).join();
    if (!ids.has(key)) { ids.set(key, pts.length); pts.push(v); }
    map[i] = ids.get(key);
  }
  const tris = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const t = [0, 1, 2].map((k) => map[mesh.triangles[i + k]]);
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t);
  }
  return { pts, tris };
}

export function openEdges({ tris }) {
  const seen = new Map();
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const a = t[k], b = t[(k + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`;
    seen.set(key, (seen.get(key) ?? 0) + (a < b ? 1 : -1));
  }
  let open = 0;
  for (const n of seen.values()) if (n !== 0) open++;
  return open;
}

// Area that hangs over air at more than 45 degrees when the part is printed as drawn, or turned by print.rotate.
function overhang({ pts, tris }, rotate) {
  const q = rotate ? pts.map((v) => turn(v, rotate)) : pts;
  let floor = Infinity, area = 0;
  for (const v of q) floor = Math.min(floor, v[2]);
  for (const t of tris) {
    const [a, b, c] = t.map((i) => q[i]);
    const n = cross(sub(b, a), sub(c, a)), len = Math.hypot(...n);
    if (len < 1e-9) continue;
    const low = Math.min(a[2], b[2], c[2]);
    if (n[2] / len < -Math.SQRT1_2 - 0.01 && low > floor + 0.05) area += len / 2;
  }
  return area;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function turn(v, { axis = [1, 0, 0], deg = 0, about = [0, 0, 0] }) {
  const l = Math.hypot(...axis), k = axis.map((x) => x / l), r = sub(v, about), a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a), d = k[0] * r[0] + k[1] * r[1] + k[2] * r[2], x = cross(k, r);
  return r.map((_, i) => r[i] * c + x[i] * s + k[i] * d * (1 - c) + about[i]);
}

function posed(part, pose) {
  let s = part.shape.clone();
  if (pose?.rotate) s = s.rotate(pose.rotate.deg, pose.rotate.about ?? [0, 0, 0], pose.rotate.axis ?? [0, 0, 1]);
  if (pose?.move) s = s.translate(pose.move);
  return s;
}

const apart = (a, b) => [0, 1, 2].some((i) => a.boundingBox.bounds[1][i] <= b.boundingBox.bounds[0][i] || b.boundingBox.bounds[1][i] <= a.boundingBox.bounds[0][i]);

export function overlaps(built, pose = {}) {
  const shapes = built.parts.map((part) => posed(part, pose[part.name])), found = [];
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    if (apart(shapes[i], shapes[j])) continue;
    const v = cad.measureVolume(shapes[i].clone().intersect(shapes[j].clone()));
    if (v > 0.01) found.push({ a: built.parts[i].name, b: built.parts[j].name, mm3: +v.toFixed(2) });
  }
  return found;
}

const DENSITY = { PLA: 1.24, PETG: 1.27, ABS: 1.04, TPU: 1.21, aluminium: 2.7, steel: 7.85 };

export function inspect(built, { bed = [220, 220, 250], motionSteps = 0 } = {}) {
  const problems = [], notes = [];
  const parts = built.parts.map((part) => {
    const w = weld(meshPart(part)), [lo, hi] = part.shape.boundingBox.bounds, size = hi.map((x, i) => x - lo[i]);
    const volume = cad.measureVolume(part.shape), open = openEdges(w), hang = overhang(w, part.print.rotate);
    let dims = size;
    if (part.print.rotate) {
      const q = w.pts.map((v) => turn(v, part.print.rotate));
      dims = [0, 1, 2].map((i) => { let a = Infinity, b = -Infinity; for (const v of q) { a = Math.min(a, v[i]); b = Math.max(b, v[i]); } return b - a; });
    }
    if (!(volume > 0)) problems.push(`"${part.name}" has no volume`);
    if (open) problems.push(`"${part.name}" is not closed: ${open} open edges`);
    const fits = dims[2] <= bed[2] && ((dims[0] <= bed[0] && dims[1] <= bed[1]) || (dims[1] <= bed[0] && dims[0] <= bed[1]));
    if (!fits) problems.push(`"${part.name}" (${dims.map((x) => x.toFixed(0)).join(' × ')} mm) does not fit a ${bed.join(' × ')} mm printer`);
    if (hang > 20) notes.push(`"${part.name}" has about ${hang.toFixed(0)} mm² of overhang past 45°, so it may need supports`);
    return { name: part.name, label: part.label, material: part.material, size: size.map((x) => +x.toFixed(2)), cm3: +(volume / 1000).toFixed(2), gramsSolid: DENSITY[part.material] ? +((volume / 1000) * DENSITY[part.material]).toFixed(1) : null };
  });
  const steps = built.motion && motionSteps ? Array.from({ length: motionSteps }, (_, i) => i / motionSteps) : [null];
  for (const t of steps) for (const o of overlaps(built, t === null ? {} : built.motion.pose(t, built.params)))
    problems.push(`"${o.a}" and "${o.b}" overlap by ${o.mm3} mm³${t === null ? '' : ` at ${Math.round(t * 100)}% of the motion`}`);
  return { title: built.title, params: built.params, parts, problems, notes, motionChecked: built.motion ? steps[0] !== null : null };
}
