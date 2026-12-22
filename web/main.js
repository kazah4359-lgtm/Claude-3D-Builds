import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const T = {
  en: { sizes: 'Sizes', parts: 'Parts', explode: 'Pull apart', checks: 'Checks', download: 'Download', loading: 'Loading the geometry kernel…', building: 'Building…', fine: 'Every part is closed, fits a 220 × 220 mm printer and overlaps nothing.', play: 'Play', stop: 'Pause', hint: 'Click a spot on the model to ask Claude to change it.', at: (n, p) => `${n}, at ${p}`, copy: 'Copy the request', copied: 'Copied. Finish the sentence in Claude.', ask: (f, n, p) => `In ${f}, on the part "${n}" near the point (${p}) mm, change this: `, own: 'Each of these models is a short text file written by an AI agent. Describe your own part in words, and it will write one for you.', how: 'How to try it', licences: 'Licences', other: 'Русский' },
  ru: { sizes: 'Размеры', parts: 'Детали', explode: 'Разобрать', checks: 'Проверка', download: 'Скачать', loading: 'Загружаю ядро геометрии…', building: 'Собираю…', fine: 'Все детали замкнуты, входят на стол 220 × 220 мм и не врезаются друг в друга.', play: 'Пуск', stop: 'Пауза', hint: 'Нажми на место в модели, чтобы попросить Claude его изменить.', at: (n, p) => `${n}, точка ${p}`, copy: 'Скопировать запрос', copied: 'Скопировано. Допиши фразу в Claude.', ask: (f, n, p) => `В файле ${f} у детали «${n}» возле точки (${p}) мм измени вот что: `, own: 'Каждая модель здесь это короткий текстовый файл, который написал ИИ-агент. Опиши словами свою деталь, и он напишет такой же для тебя.', how: 'Как попробовать', licences: 'Лицензии', other: 'English' },
};
const tr = (x) => (x && typeof x === 'object' ? x[lang] ?? x.en : x);
const $ = (id) => document.getElementById(id);
let lang = localStorage.lang ?? (navigator.language.startsWith('ru') ? 'ru' : 'en'), t = T[lang];

const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }), waiting = new Map();
let seq = 0;
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w.no(new Error(data.error)) : w.yes(data.ok); };
worker.onerror = (e) => say(e.message || 'Worker failed', true);
const call = (job, args = {}) => new Promise((yes, no) => { waiting.set(++seq, { yes, no }); worker.postMessage({ id: seq, job, ...args }); });

const say = (text, bad = false) => { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; };

// ---- scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$('view').prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 1, 8000), controls = new OrbitControls(camera, renderer.domElement);
camera.up.set(0, 0, 1); controls.enableDamping = true;
const sun = new THREE.DirectionalLight(0xffffff, 2.2), fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
sun.position.set(-0.6, -1, 1.6); fill.position.set(1, 0.6, 0.4);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a958a, 1.5), sun, fill);
const group = new THREE.Group(); scene.add(group);
let grid, mark;
const dirty = { on: true };
new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = $('view'); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty.on = true; }).observe($('view'));
controls.addEventListener('change', () => { dirty.on = true; });

let state = { file: null, params: {}, defs: {}, motion: null, playing: false, time: 0, framed: null, hidden: new Set(), picked: null };

function show({ meshes, motion, report }) {
  for (const o of [...group.children]) { group.remove(o); o.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); }); }
  for (const m of meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.vertices, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3)); g.setIndex(new THREE.BufferAttribute(m.triangles, 1));
    const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.BufferAttribute(m.edges, 3));
    const o = new THREE.Group(), solid = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    o.name = m.name; o.add(solid, new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: 0x14161a, transparent: true, opacity: 0.55 })));
    g.computeBoundingBox(); o.userData.center = g.boundingBox.getCenter(new THREE.Vector3()); o.visible = !state.hidden.has(m.name);
    o.matrixAutoUpdate = false; group.add(o);
  }
  const box = new THREE.Box3(); for (const o of group.children) box.union(o.children[0].geometry.boundingBox);
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), r = size.length() / 2;
  state.mid = mid; state.r = r;
  if (state.framed !== state.file) {
    state.framed = state.file; controls.target.copy(mid);
    const fit = r / Math.sin((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect);
    camera.position.copy(mid).add(new THREE.Vector3(0.62, -0.95, 0.62).normalize().multiplyScalar(fit * 1.02));
  }
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  const n = Math.ceil((r * 2.6) / 100) * 10; grid = new THREE.GridHelper(n * 10, n, 0x8b8880, 0x8b8880);
  grid.material.transparent = true; grid.material.opacity = 0.28; grid.rotation.x = Math.PI / 2; grid.position.set(Math.round(mid.x / 10) * 10, Math.round(mid.y / 10) * 10, box.min.z - 0.1); scene.add(grid);
  state.motion = motion; state.report = report; $('bar').hidden = !motion; $('explodeBox').hidden = meshes.length < 2;
  pick(null); paint(); place(); drawReport();
}

// Poses come from the model, through the worker. Only the newest request matters while playing.
let posing = false;
async function place() {
  dirty.on = true;
  let pose = {};
  if (state.motion && state.time > 0) { if (posing) return; posing = true; try { pose = await call('pose', { t: state.time }); } catch (e) { state.playing = false; say(e.message, true); } finally { posing = false; } }
  const pull = Number($('explode').value) * 1.1;
  for (const o of group.children) {
    const m = pose[o.name], M = new THREE.Matrix4();
    const out = o.userData.center.clone().sub(state.mid).multiplyScalar(pull); out.z += pull * state.r * 0.5 * group.children.indexOf(o);
    M.makeTranslation(out.x + (m?.move?.[0] ?? 0), out.y + (m?.move?.[1] ?? 0), out.z + (m?.move?.[2] ?? 0));
    if (m?.rotate) { const a = new THREE.Vector3(...(m.rotate.about ?? [0, 0, 0])); M.multiply(new THREE.Matrix4().makeTranslation(a)).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...(m.rotate.axis ?? [0, 0, 1])).normalize(), (m.rotate.deg * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(a.negate())); }
    o.matrix.copy(M);
  }
  dirty.on = true;
}

let last = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state.playing && state.motion) { state.time = (state.time + dt / state.motion.seconds) % 1; $('time').value = state.time; place(); }
  controls.update();
  if (dirty.on) { dirty.on = false; renderer.render(scene, camera); }
});

// ---- panel
function paint() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t];
  $('lang').textContent = t.other; $('play').textContent = state.playing ? t.stop : t.play; $('copy').textContent = t.copy;
  $('time').setAttribute('aria-label', tr(state.motion?.label) ?? 'Motion');
  $('picked').textContent = state.picked ? t.at(state.picked.name, state.picked.point) : t.hint; $('copy').disabled = !state.picked;
}

function drawParams() {
  $('params').replaceChildren(...Object.entries(state.defs).map(([k, d]) => {
    const l = document.createElement('label'), s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input');
    s.textContent = tr(d.label) ?? k; i.dataset.key = k;
    if (typeof d.value === 'boolean') { i.type = 'checkbox'; i.checked = state.params[k]; l.append(s, i); i.onchange = () => { state.params[k] = i.checked; rebuild(); }; return l; }
    const text = () => { o.textContent = `${state.params[k]}${d.unit === '°' ? '°' : d.unit ? ` ${d.unit}` : ''}`; };
    Object.assign(i, { type: 'range', min: d.min ?? 0, max: d.max ?? d.value * 3, step: d.step ?? 'any' }); i.value = state.params[k];
    i.oninput = () => { state.params[k] = Number(i.value); text(); rebuild(); }; text(); l.append(s, o, i); return l;
  }));
}

function drawReport() {
  $('parts').replaceChildren(...state.report.parts.map((p, n) => {
    const b = document.createElement('button'), i = document.createElement('i'), a = document.createElement('span'), c = document.createElement('span');
    b.className = 'part'; b.ariaPressed = String(!state.hidden.has(p.name)); i.style.background = `#${group.children[n].children[0].material.color.getHexString()}`; a.textContent = tr(p.label); c.textContent = p.size.map((x) => Math.round(x)).join(' × '); c.className = 'num';
    b.onclick = () => { state.hidden.has(p.name) ? state.hidden.delete(p.name) : state.hidden.add(p.name); group.children[n].visible = !state.hidden.has(p.name); b.ariaPressed = String(group.children[n].visible); dirty.on = true; };
    b.append(i, a, c); return b;
  }));
  const { problems, notes } = state.report, rows = [...problems.map((x) => [x, 'bad']), ...notes.map((x) => [x, ''])];
  if (!problems.length) rows.unshift([t.fine, '']);
  $('notes').replaceChildren(...rows.map(([x, c]) => Object.assign(document.createElement('li'), { textContent: x, className: c })));
}

function drawTitle() {
  const name = tr(state.title) ?? ''; $('title').textContent = name; document.title = `${name} · Lepka CAD`;
  [...$('models').options].forEach((o, i) => { o.textContent = tr(state.models[i].title); });
}

let busy = false, again = false;
async function rebuild() {
  if (busy) { again = true; return; }
  busy = true; const slow = setTimeout(() => say(t.building), 250);
  try { do { again = false; const r = await call('build', { params: { ...state.params } }); if (!again) { show(r); say(''); } } while (again); }
  catch (e) { say(e.message, true); }
  finally { clearTimeout(slow); if ($('status').textContent === t.building) say(''); busy = false; if (again) rebuild(); }
}

async function load(file, keep = false) {
  say(t.loading);
  try {
    const res = await fetch(`models/${file}?${Date.now()}`); if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const { defs, title } = await call('load', { code: await res.text() }), old = keep ? state.params : {};
    Object.assign(state, { file, defs, params: Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, old[k] ?? d.value])) });
    if (!keep) { state.hidden.clear(); state.time = 0; $('time').value = 0; $('explode').value = 0; }
    state.title = title ?? file; drawTitle(); drawParams(); await rebuild();
  } catch (e) { say(e.message, true); }
}

// ---- pick a spot
const ray = new THREE.Raycaster(); let down;
function pick(hit) {
  if (mark) { mark.parent?.remove(mark); mark.geometry.dispose(); mark.material.dispose(); mark = null; }
  state.picked = null;
  if (hit) {
    const o = hit.object.parent, q = o.worldToLocal(hit.point.clone());
    mark = new THREE.Mesh(new THREE.SphereGeometry(state.r * 0.014, 20, 14), new THREE.MeshBasicMaterial({ color: 0xd4541f, depthTest: false })); mark.renderOrder = 9; mark.position.copy(q); o.add(mark);
    state.picked = { name: o.name, point: q.toArray().map((x) => x.toFixed(1)).join(', ') };
  }
  dirty.on = true; paint();
}
renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const b = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
  pick(ray.intersectObjects(group.children.filter((o) => o.visible).map((o) => o.children[0]), false)[0]);
});

$('copy').onclick = async () => { await navigator.clipboard.writeText(t.ask(state.file, state.picked.name, state.picked.point)); $('copy').textContent = t.copied; };
$('play').onclick = () => { state.playing = !state.playing; paint(); };
$('time').oninput = (e) => { state.playing = false; state.time = Number(e.target.value); paint(); place(); };
$('explode').oninput = place;
$('lang').onclick = () => { lang = localStorage.lang = lang === 'ru' ? 'en' : 'ru'; t = T[lang]; paint(); drawTitle(); drawParams(); if (state.report) drawReport(); };
$('models').onchange = (e) => { state.playing = false; location.hash = e.target.value; load(e.target.value); };
$('files').onclick = async (e) => {
  const f = e.target.dataset.f; if (!f) return; e.target.disabled = true;
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await call('export', { format: f })])); a.download = `${state.file.replace(/\.m?js$/, '')}.${f}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
  catch (err) { say(err.message, true); } finally { e.target.disabled = false; }
};

paint();
const { live, models } = await (await fetch('models.json')).json();
state.models = models; $('models').replaceChildren(...models.map((m) => new Option(tr(m.title), m.file))); $('models').hidden = models.length < 2; $('own').hidden = live; $('pick').hidden = !live;
const first = models.find((m) => m.file === decodeURIComponent(location.hash.slice(1)))?.file ?? models[0].file; $('models').value = first;
if (live) new EventSource('events').onmessage = () => load(state.file, true);
await load(first);
