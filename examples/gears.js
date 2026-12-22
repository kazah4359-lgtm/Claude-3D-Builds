export const title = { en: 'Hand-cranked gears', ru: 'Шестерни с ручкой' };

export const params = {
  small: { label: { en: 'Small gear teeth', ru: 'Зубья малой шестерни' }, value: 18, min: 17, max: 30, step: 1 },
  large: { label: { en: 'Large gear teeth', ru: 'Зубья большой шестерни' }, value: 36, min: 20, max: 48, step: 1 },
  module: { label: { en: 'Tooth size (module)', ru: 'Размер зуба (модуль)' }, value: 2, min: 1.5, max: 2.5, step: 0.25, unit: 'mm' },
  thick: { label: { en: 'Gear thickness', ru: 'Толщина шестерён' }, value: 9, min: 5, max: 16, step: 1, unit: 'mm' },
  gap: { label: { en: 'Clearance', ru: 'Зазор' }, value: 0.3, min: 0.15, max: 0.5, step: 0.05, unit: 'mm' },
};

const POST = 5, FLOOR = 5, RAD = Math.PI / 180;
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

// Involute gear with a 20° pressure angle. Tooth 0 points along +X.
function gear(cad, z, m, gap) {
  const rp = (m * z) / 2, rb = rp * Math.cos(20 * RAD), tip = rp + m, root = rp - 1.25 * m, from = Math.max(rb, root);
  const inv = (a) => Math.tan(a) - a;
  const half = (r) => Math.PI / (2 * z) - gap / (2 * rp) + inv(20 * RAD) - inv(Math.acos(Math.min(1, rb / r)));
  const step = (2 * Math.PI) / z, mid = (from + tip) / 2;
  let pen = cad.draw(polar(root, -half(from)));
  for (let i = 0; i < z; i++) {
    const c = i * step;
    if (from > root + 1e-6) pen = pen.lineTo(polar(from, c - half(from)));
    pen = pen.threePointsArcTo(polar(tip, c - half(tip)), polar(mid, c - half(mid)))
      .threePointsArcTo(polar(tip, c + half(tip)), polar(tip, c))
      .threePointsArcTo(polar(from, c + half(from)), polar(mid, c + half(mid)));
    if (from > root + 1e-6) pen = pen.lineTo(polar(root, c + half(from)));
    if (i < z - 1) pen = pen.threePointsArcTo(polar(root, c + step - half(from)), polar(root, c + step / 2));
  }
  return pen.threePointsArcTo(polar(root, -half(from)), polar(root, -step / 2)).close();
}

const span = (p) => ((p.small + p.large) * p.module) / 2;

export function build({ cad, p }) {
  const { makeCylinder, drawRoundedRectangle } = cad;
  const a = span(p), rs = (p.small * p.module) / 2, rl = (p.large * p.module) / 2, lift = FLOOR + 1.5;

  let base = drawRoundedRectangle(a + 44, 44, 14).sketchOnPlane('XY').extrude(FLOOR).chamfer(1, (e) => e.inPlane('XY', FLOOR)).translate([a / 2, 0, 0]);
  for (const x of [0, a]) base = base
    .fuse(makeCylinder(POST + 3, 1.5, [x, 0, FLOOR]))
    .fuse(makeCylinder(POST, p.thick + 3, [x, 0, lift]).chamfer(0.8, (e) => e.inPlane('XY', lift + p.thick + 3)));

  const bore = () => makeCylinder(POST + p.gap, p.thick + 40, [0, 0, -5]);
  const small = gear(cad, p.small, p.module, p.gap).sketchOnPlane('XY').extrude(p.thick).cut(bore()).translate([0, 0, lift]);

  let large = gear(cad, p.large, p.module, p.gap).sketchOnPlane('XY').extrude(p.thick);
  const ring = (POST + 4 + rl - 1.25 * p.module - 4) / 2, hole = Math.min((rl - 1.25 * p.module - 4 - POST - 4) / 2, ring * 0.5 - 2);
  if (hole > 3) for (let i = 1; i < 6; i++) large = large.cut(makeCylinder(hole, p.thick + 2, [...polar(ring, i * 60 * RAD), -1]));
  const knob = makeCylinder(5, 22, [ring, 0, p.thick]).chamfer(1.2, (e) => e.inPlane('XY', p.thick + 22));
  large = large.fuse(knob).cut(bore()).rotate(180 + 180 / p.large, [0, 0, 0], [0, 0, 1]).translate([a, 0, lift]);

  return [
    { name: 'base', label: { en: 'Base', ru: 'Основание' }, shape: base, color: '#5b6573' },
    { name: 'small gear', label: { en: 'Small gear', ru: 'Малая шестерня' }, shape: small, color: '#e8713c' },
    { name: 'large gear', label: { en: 'Large gear', ru: 'Большая шестерня' }, shape: large, color: '#e9c46a' },
  ];
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export const motion = {
  label: { en: 'Turn the knob', ru: 'Крутить ручку' },
  seconds: (p) => (p.small / gcd(p.small, p.large)) * 5,
  pose(t, p) {
    const deg = t * 360 * (p.small / gcd(p.small, p.large));
    return {
      'large gear': { rotate: { deg, axis: [0, 0, 1], about: [span(p), 0, 0] } },
      'small gear': { rotate: { deg: (-deg * p.large) / p.small, axis: [0, 0, 1], about: [0, 0, 0] } },
    };
  },
};
