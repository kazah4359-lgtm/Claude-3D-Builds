import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import opencascade from 'replicad-opencascadejs';
import { setKernel } from './kernel.js';

export const wasmPath = createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm');
let ready;
export const startKernel = () => (ready ??= readFile(wasmPath).then((wasmBinary) => opencascade({ wasmBinary, print() {}, printErr() {} })).then(setKernel));
export const loadModel = async (file) => import(`${pathToFileURL(file).href}?t=${(await stat(file)).mtimeMs}`);
