// The kernel throws bare WebAssembly exceptions. This names the call and the model's line instead.
import * as replicad from 'replicad';

const MODEL_LINE = /(?:([^/\\?]+\.m?js)\?t=[\d.]+|blob:[^\s)]*?):(\d+):\d+\)?$/;

function hereStack() {
  const keep = Error.stackTraceLimit; Error.stackTraceLimit = 60;
  try { return new Error().stack ?? ''; } finally { Error.stackTraceLimit = keep; }
}

function modelLine(stack = hereStack()) {
  for (const l of stack.split('\n')) { const m = l.trim().match(MODEL_LINE); if (m) return `${m[1] ?? 'the model'}, line ${m[2]}`; }
  return null;
}

const HINTS = [
  [/deleted/, () => 'this shape was already used up by an earlier fuse, cut, translate or similar. Call .clone() on it before that step'],
  [/^(fillet|chamfer)$/, () => 'no edge can take this size. Use a smaller one, pick fewer edges, or do it before joining the shapes'],
  [/^shell$/, () => 'the wall may be thicker than a curve allows. Use a thinner wall, or cut a smaller copy out instead'],
  [/.*/, () => 'the geometry kernel could not do this step. Look for shapes that only touch, zero sizes, or an outline that crosses itself'],
];

// For a mistake in the model's own code, such as a misspelled name.
export function locate(e) {
  const at = !e?.explained && e instanceof Error && modelLine(e.stack ?? '');
  return at ? Object.assign(new Error(`${at}: ${e.message}`), { explained: true }) : e;
}

function wrap(name, fn) {
  const w = function (...args) {
    try { return new.target ? Reflect.construct(fn, args, new.target) : fn.apply(this, args); }
    catch (e) {
      if (e?.explained) throw e;
      const real = e instanceof Error, gone = real && /deleted/.test(e.message), at = modelLine();
      const why = real && !gone ? e.message : HINTS.find(([r]) => r.test(gone ? 'deleted' : name))[1]();
      const sizes = args.filter((a) => typeof a === 'number').join(', ');
      throw Object.assign(new Error(`${at ? `${at}: ` : ''}${name}(${sizes}) failed: ${why}`), { explained: true });
    }
  };
  return Object.defineProperty(w, 'name', { value: fn.name });
}

const isClass = (f) => /^class\b/.test(Function.prototype.toString.call(f));
const done = new Set([Object.prototype, Function.prototype]);

export const cad = Object.fromEntries(Object.entries(replicad).map(([name, x]) => {
  if (typeof x !== 'function') return [name, x];
  if (!isClass(x)) return [name, wrap(name, x)];
  for (let proto = x.prototype; proto && !done.has(proto); proto = Object.getPrototypeOf(proto)) {
    done.add(proto);
    for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(proto)))
      if (k !== 'constructor' && k !== 'delete' && typeof d.value === 'function' && d.configurable) Object.defineProperty(proto, k, { ...d, value: wrap(k, d.value) });
  }
  return [name, x];
}));
