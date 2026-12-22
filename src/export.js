// Files for printers and other CAD programs.
import { exportSTEP } from 'replicad';
import { zipSync, strToU8 } from 'fflate';
import { meshPart, weld } from './kernel.js';

export function toSTL(built) {
  const all = built.parts.map((part) => weld(meshPart(part, 0.02, 0.1)));
  const n = all.reduce((s, m) => s + m.tris.length, 0), view = new DataView(new ArrayBuffer(84 + n * 50));
  view.setUint32(80, n, true);
  let o = 84;
  for (const { pts, tris } of all) for (const t of tris) {
    const [a, b, c] = t.map((i) => pts[i]);
    const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]);
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w) || 1;
    for (const x of [...w.map((k) => k / l), ...a, ...b, ...c]) { view.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return new Uint8Array(view.buffer);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function to3MF(built) {
  const base = built.parts.map((p) => `<base name="${esc(p.name)}" displaycolor="${p.color.toUpperCase()}FF"/>`).join('');
  const objects = built.parts.map((part, i) => {
    const { pts, tris } = weld(meshPart(part, 0.02, 0.1));
    const v = pts.map((q) => `<vertex x="${q[0].toFixed(4)}" y="${q[1].toFixed(4)}" z="${q[2].toFixed(4)}"/>`).join('');
    const t = tris.map((q) => `<triangle v1="${q[0]}" v2="${q[1]}" v3="${q[2]}"/>`).join('');
    return `<object id="${i + 2}" type="model" name="${esc(part.name)}" pid="1" pindex="${i}"><mesh><vertices>${v}</vertices><triangles>${t}</triangles></mesh></object>`;
  }).join('');
  const items = built.parts.map((_, i) => `<item objectid="${i + 2}"/>`).join('');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zipSync({
    '[Content_Types].xml': strToU8(`${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    '_rels/.rels': strToU8(`${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    '3D/3dmodel.model': strToU8(`${xml}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${esc(built.title)}</metadata><resources><basematerials id="1">${base}</basematerials>${objects}</resources><build>${items}</build></model>`),
  });
}

export async function toSTEP(built) {
  const blob = exportSTEP(built.parts.map((p) => ({ shape: p.shape.clone(), name: p.name, color: p.color })), { unit: 'MM', modelUnit: 'MM' });
  return new Uint8Array(await blob.arrayBuffer());
}

export const exporters = { stl: toSTL, '3mf': to3MF, step: toSTEP };
