export const title = { en: 'SIM card box', ru: 'Коробочка для сим-карт' };

export const params = {
  cards: { label: { en: 'Cards', ru: 'Сим-карт' }, value: 10, min: 2, max: 20, step: 2 },
  format: { label: { en: 'Format: 1 nano, 2 micro, 3 mini', ru: 'Формат: 1 nano, 2 micro, 3 mini' }, value: 1, min: 1, max: 3, step: 1 },
  gap: { label: { en: 'Lid clearance', ru: 'Зазор крышки' }, value: 0.3, min: 0.2, max: 0.5, step: 0.05, unit: 'mm' },
  plate: { label: { en: 'Lay out for printing', ru: 'Разложить для печати' }, value: false },
};

const CARD = { 1: [12.3, 8.8], 2: [15, 12], 3: [25, 15] };    // length, width; all are under 0.85 mm thick
const PLAY = 0.3;                                             // around a card, per side
const FLOOR = 1.2, WELL = 1.6, POCKET = 1.2, SEAT = FLOOR + WELL + POCKET;
const LID = 2.4, LAND = 0.6, SLOPE = LID - LAND;              // the lid's edge: a short upright, then 45°
const WALL = 2.4, RIB = 1.6, MARGIN = 1.2, MIDDLE = 6, SILL = 5, BUMP = 2.4;
const SIDE = SLOPE + 0.6;                                     // keeps the pockets clear of the rails above them, so cards lift straight out

function sizes(p) {
  const [length, width] = CARD[Math.round(p.format)].map((x) => x + 2 * PLAY);
  const columns = Math.ceil(p.cards / 2);
  const inner = columns * width + (columns - 1) * RIB;
  const total = WALL + MARGIN + inner + SILL, back = -total / 2 + WALL, front = total / 2;
  const groove = MIDDLE / 2 + length + SIDE;                  // half the width of the lid's groove
  return { length, width, columns, total, back, front, groove, outer: groove + WALL };
}

// The lid's cross-section, or the groove's, from Z = 0 up. The groove also runs on past the top of the box.
function dovetail(cad, half, past = 0) {
  const n = half - SLOPE;
  let pen = cad.draw([-half, 0]).lineTo([half, 0]).lineTo([half, LAND]).lineTo([n, LID]);
  if (past) pen = pen.lineTo([n, LID + past]).lineTo([-n, LID + past]);
  return pen.lineTo([-n, LID]).lineTo([-half, LAND]).close();
}

// A shape drawn from the side (X, Z) and centred on Y = 0.
const across = (drawing, w) => drawing.sketchOnPlane('XZ', [0, w / 2, 0]).extrude(w);

export function build({ cad, p }) {
  const { draw, drawRoundedRectangle, makeBaseBox } = cad;
  const s = sizes(p), top = SEAT + LID;
  const bump = p.gap + 0.2, notch = bump + 0.2, bumpX = s.front - BUMP;

  let box = drawRoundedRectangle(s.total, 2 * s.outer, 2).sketchOnPlane('XY').extrude(top)
    .chamfer(0.6, (e) => e.inPlane('XY', 0)).chamfer(0.6, (e) => e.inPlane('XY', top));
  box = box.cut(dovetail(cad, s.groove, 1).sketchOnPlane('YZ', [s.back, 0, 0]).extrude(s.total).translate([0, 0, SEAT]));

  // Press a card's inner end down into the well and its outer end lifts out. The slot between the rows makes room for a finger.
  const well = s.length * 0.4;
  for (let i = 0; i < s.columns; i++) {
    const x = s.back + MARGIN + s.width / 2 + i * (s.width + RIB);
    box = box.cut(makeBaseBox(s.width - 3, MIDDLE + 1, 10).translate([x, 0, FLOOR]));
    for (const side of [-1, 1]) box = box
      .cut(makeBaseBox(s.width, s.length, 10).translate([x, side * (MIDDLE + s.length) / 2, FLOOR + WELL]))
      .cut(makeBaseBox(s.width, well, 10).translate([x, side * (MIDDLE + well) / 2, FLOOR]));
  }

  // The bump on the front sill clicks into a notch under the closed lid.
  const half = bump + 0.3;
  box = box.fuse(across(draw([bumpX - half, SEAT - 0.5]).lineTo([bumpX + half, SEAT - 0.5]).lineTo([bumpX + half, SEAT])
    .lineTo([bumpX + 0.3, SEAT + bump]).lineTo([bumpX - 0.3, SEAT + bump]).lineTo([bumpX - half, SEAT]).close(), 6));

  // The lid, with its underside on Z = 0. A channel lets it slide freely over the bump until the last 2 mm.
  const rear = s.back + 0.3, open = half + 0.2, ridge = bumpX - open - 1.2;
  const slice = (half, x) => dovetail(cad, half).sketchOnPlane('YZ', [x, 0, 0]), wide = s.groove - p.gap;
  let lid = slice(wide, rear + 1.5).extrude(s.front - rear - 1.5)
    .fuse(slice(wide - 0.6, rear).loftWith(slice(wide, rear + 1.5), { ruled: true }));     // narrower at the rear, to find the groove
  lid = lid.cut(across(draw([rear - 1, 0]).lineTo([ridge, 0]).lineTo([ridge - notch, notch]).lineTo([rear - 1, notch]).close(), 7))
    .cut(across(draw([bumpX - open, 0]).lineTo([bumpX + open, 0]).lineTo([bumpX + open - notch, notch]).lineTo([bumpX - open + notch, notch]).close(), 7));
  for (const d of [7, 9.5, 12]) lid = lid.cut(across(draw([s.front - d - 0.7, LID]).lineTo([s.front - d, LID - 0.7]).lineTo([s.front - d + 0.7, LID]).close(), 16));

  // The lid prints upside down, so its channel faces up and its good side lies on the bed.
  lid = p.plate ? lid.rotate(180, [0, 0, LID / 2], [1, 0, 0]).translate([0, 2 * s.outer + 5, 0]) : lid.translate([0, 0, SEAT]);

  return [
    { name: 'box', label: { en: 'Box', ru: 'Коробочка' }, shape: box, color: '#3f7fbf' },
    { name: 'lid', label: { en: 'Lid', ru: 'Крышка' }, shape: lid, color: '#e8713c', print: p.plate ? {} : { rotate: { axis: [1, 0, 0], deg: 180 } } },
  ];
}

export const motion = {
  label: { en: 'Slide the lid', ru: 'Выдвинуть крышку' },
  seconds: 5,
  pose(t, p) {
    const s = sizes(p);
    return p.plate ? {} : { lid: { move: [((1 - Math.cos(2 * Math.PI * t)) / 2) * (s.total + 4), 0, 0] } };
  },
};
