export const title = { en: 'Phone rack', ru: 'Стойка для телефонов' };

export const params = {
  phones: { label: { en: 'Phones', ru: 'Телефонов' }, value: 5, min: 1, max: 10, step: 1 },
  thickness: { label: { en: 'Phone thickness with case', ru: 'Толщина телефона в чехле' }, value: 13, min: 8, max: 20, step: 0.5, unit: 'mm' },
  width: { label: { en: 'Rack width', ru: 'Ширина стойки' }, value: 84, min: 60, max: 140, step: 2, unit: 'mm' },
  height: { label: { en: 'Divider height', ru: 'Высота перегородок' }, value: 70, min: 30, max: 110, step: 5, unit: 'mm' },
  lean: { label: { en: 'Lean', ru: 'Наклон' }, value: 14, min: 0, max: 25, step: 1, unit: '°' },
};

const WALL = 3.2, BASE = 30, SEAT = 5, EDGE = 7;

export function build({ cad, p }) {
  const { drawRoundedRectangle, draw, makeBaseBox } = cad;
  const pitch = (p.thickness + WALL) / Math.cos((p.lean * Math.PI) / 180);
  const depth = p.phones * pitch + WALL + 2 * EDGE + Math.tan((p.lean * Math.PI) / 180) * p.height;
  const front = -depth / 2 + EDGE;

  let rack = drawRoundedRectangle(p.width + 12, depth, 8).sketchOnPlane('XY').extrude(BASE).chamfer(1.2, (e) => e.inPlane('XY', BASE));

  // Dividers lean back, so a phone rests on the one behind it.
  for (let i = 0; i <= p.phones; i++) {
    const plate = drawRoundedRectangle(p.width, p.height + 12, 9).sketchOnPlane('XZ').extrude(WALL)
      .translate([0, WALL, (p.height + 12) / 2 - 12])
      .rotate(-p.lean, [0, 0, 0], [1, 0, 0])
      .translate([0, front + i * pitch, BASE]);
    rack = rack.fuse(plate);
  }

  // Each phone sits in a shallow seat with a hole for its charging plug.
  for (let i = 0; i < p.phones; i++) {
    const y = front + i * pitch + WALL / Math.cos((p.lean * Math.PI) / 180);
    rack = rack.cut(makeBaseBox(15, p.thickness - 1, BASE).translate([0, y + (p.thickness - 1) / 2 + 0.5, 0]));
  }

  // Cables leave through a tunnel. Its roof is a 45° gable, so it prints with no supports.
  const w = 15, side = BASE - SEAT - w;
  const tunnel = draw([-w, -1]).lineTo([w, -1]).lineTo([w, side]).lineTo([0, side + w]).lineTo([-w, side]).close()
    .sketchOnPlane('XZ', [0, depth / 2 + 1, 0]).extrude(depth - EDGE + 1);
  rack = rack.cut(tunnel);

  return [{ name: 'rack', label: { en: 'Rack', ru: 'Стойка' }, shape: rack, color: '#3f7fbf', material: 'PETG' }];
}
