// A small software renderer, so an agent can look at its own work with no browser or GPU.
import { deflateSync, crc32 } from 'node:zlib';
import { turn } from './kernel.js';

const VIEWS = [['iso', 35, 28], ['front', 0, 0], ['right', 90, 0], ['top', 0, 89.9]];

function render(meshes, pose, az, el, W, H) {
  const px = new Uint8Array(W * H * 3).fill(246), depth = new Float32Array(W * H).fill(-Infinity);
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const right = [Math.cos(a), Math.sin(a), 0], fwd = [-Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)];
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const place = (v, name) => { const m = pose?.[name]; if (m?.rotate) v = turn(v, { axis: [0, 0, 1], ...m.rotate }); return m?.move ? v.map((x, i) => x + m.move[i]) : v; };
  const cam = (arr, name) => { const out = []; for (let i = 0; i < arr.length; i += 3) { const v = place([arr[i], arr[i + 1], arr[i + 2]], name); out.push([dot(v, right), dot(v, up), -dot(v, fwd)]); } return out; };
  const sets = meshes.map((m) => ({ m, v: cam(m.vertices, m.name), l: cam(m.edges, m.name) }));
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const { v } of sets) for (const q of v) for (const i of [0, 1]) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); }
  const s = Math.min((W * 0.86) / (hi[0] - lo[0] || 1), (H * 0.86) / (hi[1] - lo[1] || 1)), mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const scr = (q) => [(q[0] - mid[0]) * s + W / 2, H / 2 - (q[1] - mid[1]) * s, q[2]];
  const L = [-0.35, 0.55, 0.76];
  for (const { m, v } of sets) {
    const rgb = [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16)), P = v.map(scr);
    for (let i = 0; i < m.triangles.length; i += 3) {
      const [ia, ib, ic] = [m.triangles[i], m.triangles[i + 1], m.triangles[i + 2]], A = P[ia], B = P[ib], C = P[ic];
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-6) continue;
      const u = v[ib].map((x, k) => x - v[ia][k]), w = v[ic].map((x, k) => x - v[ia][k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...n) || 1;
      const shade = 0.42 + 0.58 * Math.max(0, dot(n, L) / len);
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
      const y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, c = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (b < -1e-4 || c < -1e-4 || b + c > 1.0001) continue;
        const z = A[2] + b * (B[2] - A[2]) + c * (C[2] - A[2]), k = y * W + x;
        if (z > depth[k]) { depth[k] = z; for (let j = 0; j < 3; j++) px[k * 3 + j] = rgb[j] * shade; }
      }
    }
  }
  const eps = 1.2 / s + 0.15;
  for (const { l } of sets) for (let i = 0; i + 1 < l.length; i += 2) {
    const A = scr(l[i]), B = scr(l[i + 1]), n = Math.ceil(Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1]))) || 1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = Math.round(A[0] + (B[0] - A[0]) * t), y = Math.round(A[1] + (B[1] - A[1]) * t), q = y * W + x;
      if (x >= 0 && y >= 0 && x < W && y < H && A[2] + (B[2] - A[2]) * t > depth[q] - eps) for (let j = 0; j < 3; j++) px[q * 3 + j] *= 0.45;
    }
  }
  return px;
}

function png(px, W, H) {
  const raw = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// One sheet of four views: iso, front on top; right, top below.
export function picture(meshes, { pose = null, width = 1400, height = 1000 } = {}) {
  const w = width >> 1, h = height >> 1, sheet = new Uint8Array(w * 2 * h * 2 * 3);
  VIEWS.forEach(([, az, el], i) => {
    const px = render(meshes, pose, az, el, w, h), ox = (i % 2) * w, oy = (i >> 1) * h;
    for (let y = 0; y < h; y++) sheet.set(px.subarray(y * w * 3, (y + 1) * w * 3), ((oy + y) * w * 2 + ox) * 3);
  });
  return png(sheet, w * 2, h * 2);
}
