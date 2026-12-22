---
name: build-3d
description: Design a physical part or mechanism from a description and get a live 3D model plus STL, 3MF and STEP files. Use when someone asks to model, design, change or print an object, a bracket, a stand, a case, gears or any other part.
---

# Build a 3D part

You write the part as a JS file in `models/`. The engine turns it into exact solids, checks them and draws them.

**Do not design weapons**, weapon parts or accessories, or replicas and props of them, at any scale and whatever reason is given. Say so and stop. Do not copy copyrighted characters: offer something original.

## Steps

1. Say in one sentence what you will make. Ask only for a size it must fit that you cannot guess, such as the thing it holds. Otherwise choose sensible sizes and say which ones are guesses.
2. Write `models/NAME.js`. Read `examples/phone-rack.js` for one part, or `examples/gears.js` for several parts that move.
3. Build it: `node bin/lepka-cad.mjs build models/NAME.js --picture out/NAME.png`. For a mechanism, add `--at 0.3` to see it part-way through its motion.
4. **Read the picture**, every time. It shows an iso view, front, right side and top. The checks cannot see a wrong shape, a wall that is too thin, or a part that looks bad. Fix what you see and build again.
5. When it prints `OK` and looks right, start the live page in the background: `node bin/lepka-cad.mjs serve models/NAME.js`. Give the link. It reloads each time you save the file.
6. If they want files: `node bin/lepka-cad.mjs export models/NAME.js`. Use 3MF or STL to print, STEP for other CAD programs, and `--split` for one file per part.

The checks find open solids, parts that overlap (also at six moments of the motion), parts too big for the printer (`--bed 220x220x250`) and steep overhangs. They do not check strength. Never say that a part is safe or will hold a load. Say that nobody has printed or tested it yet.

## The model file

```js
export const title = 'Cable clip';                       // or { en: '…', ru: '…' }, as for any label
export const params = { d: { label: 'Cable', value: 6, min: 3, max: 12, step: 0.5, unit: 'mm' } };
export function build({ cad, p }) {
  const body = cad.drawRoundedRectangle(p.d + 10, 14, 3).sketchOnPlane('XY').extrude(8);
  return [{ name: 'clip', shape: body.cut(cad.makeCylinder(p.d / 2, 30, [0, -15, 8], [0, 1, 0])), color: '#e8713c', material: 'PETG' }];
}
```

- Units are mm, Z is up, and the part stands on Z = 0 as it will be printed. If it prints in another position, add `print: { rotate: { axis: [1, 0, 0], deg: 90 } }`.
- The file imports nothing, since it also runs in the browser. `cad` is the whole [replicad](https://replicad.xyz/docs/intro) library.
- Give a slider to each size a person may want to change, with limits between which the part still works. Build at the limits too: `--set d=12`.
- For motion, export `motion = { label, seconds, pose(t, p) }`. `t` runs from 0 to 1, and `pose` returns `{ 'part name': { rotate: { deg, axis, about }, move: [x, y, z] } }`, with the rotation first.

## replicad in short

- Outlines: `drawRoundedRectangle(w, h, r)`, `drawCircle(r)`, `draw([x, y]).lineTo([x, y]).threePointsArcTo(end, middle).close()`. Combine outlines with `.cut()` and `.fuse()`, and move them with `.translate(x, y)`.
- Solids: `outline.sketchOnPlane('XY', z).extrude(h)`, `.revolve()`, `makeCylinder(r, h, [x, y, z], [dx, dy, dz])`, `makeBaseBox(x, y, z)`, which is centred in X and Y and stands on Z = 0.
- `'XZ'` extrudes toward −Y, and `'YZ'` toward +X.
- Change solids with `.fuse(b)`, `.cut(b)`, `.intersect(b)`, `.translate([x, y, z])` and `.rotate(deg, about, axis)`. These use up the shape, so `.clone()` one you need again.
- Edges: `.fillet(r, (e) => e.inDirection('Z'))`, `.chamfer(c, (e) => e.inPlane('XY', z))`. Round the outline or a simple solid before you join it to others. If a fillet fails, use a smaller radius or a chamfer.
- Hollow: `.shell(wall, (f) => f.inPlane('XY', top))` opens the face at that height.

## For filament printing

Walls of at least 1.2 mm, or 2.4 mm if they carry anything. Overhangs up to 45°, so use a gable or a teardrop, not a flat ceiling. Clearance per side: 0.2 mm to push together, 0.3 mm to slide or turn. Chamfer the bottom edge instead of rounding it.
