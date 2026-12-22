import { watch } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { loadModel, wasmPath } from './node.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), web = path.join(root, 'web');

async function bundle() {
  const r = await esbuild.build({ entryPoints: [path.join(web, 'main.js'), path.join(web, 'worker.js')], bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', external: ['module', 'node:*', 'fs', 'path', 'url'], outdir: '/', write: false, legalComments: 'eof', logLevel: 'error' });
  return Object.fromEntries(r.outputFiles.map((f) => [path.basename(f.path), Buffer.from(f.contents)]));
}
const titleOf = async (file) => { try { return (await loadModel(file)).title ?? path.basename(file); } catch { return path.basename(file); } };

export async function serve(file, port) {
  if (!file) throw new Error('Give the path of a model file');
  const model = path.resolve(file), name = path.basename(model), js = await bundle(), clients = new Set();
  await readFile(model);
  const routes = {
    '/': async () => ['text/html; charset=utf-8', await readFile(path.join(web, 'index.html'))],
    '/main.js': () => ['text/javascript', js['main.js']], '/worker.js': () => ['text/javascript', js['worker.js']],
    '/replicad_single.wasm': async () => ['application/wasm', await readFile(wasmPath)],
    '/models.json': async () => ['application/json', JSON.stringify({ live: true, models: [{ file: name, title: await titleOf(model) }] })],
    [`/models/${name}`]: async () => ['text/javascript', await readFile(model)],
  };
  const server = http.createServer(async (req, res) => {
    // Only this computer may read the model, also when another site points its own name here.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return res.writeHead(403).end();
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (url === '/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(':ok\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return; }
    try { const [type, body] = await routes[url](); res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); } catch { res.writeHead(404).end(); }
  });
  let timer; // Editors save by replacing the file, so watch its folder.
  watch(path.dirname(model), (_, f) => { if (f === name) { clearTimeout(timer); timer = setTimeout(() => clients.forEach((c) => c.write('data: changed\n\n')), 120); } });
  await new Promise((yes, no) => server.once('error', no).listen(port, '127.0.0.1', yes));
  console.log(`${name} is live at http://localhost:${port}`);
}

export async function site(out) {
  await mkdir(path.join(out, 'models'), { recursive: true });
  const files = (await readdir(path.join(root, 'examples'))).filter((f) => f.endsWith('.js')).sort(), models = [];
  for (const f of files) { await copyFile(path.join(root, 'examples', f), path.join(out, 'models', f)); models.push({ file: f, title: await titleOf(path.join(root, 'examples', f)) }); }
  for (const [f, data] of Object.entries(await bundle())) await writeFile(path.join(out, f), data);
  await copyFile(wasmPath, path.join(out, 'replicad_single.wasm'));
  await copyFile(path.join(web, 'index.html'), path.join(out, 'index.html'));
  await copyFile(path.join(root, 'THIRD_PARTY.md'), path.join(out, 'THIRD_PARTY.md'));
  await copyFile(path.join(root, 'docs', 'preview.png'), path.join(out, 'preview.png'));
  await writeFile(path.join(out, 'models.json'), JSON.stringify({ live: false, models }));
  console.log(`${files.length} models written to ${out}`);
}
