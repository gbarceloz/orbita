// Prepara public/models/estacao-luz.bin: um byte por vértice com a luz ambiente que chega a ele.
// Só é preciso rodar quando o modelo da Estação mudar. Pede um compilador C++ (g++ ou clang++).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'luz-'));
const b = readFileSync(join(raiz, 'public/models/estacao.glb')), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
const ler = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], k = a.count * (a.type === 'VEC3' ? 3 : 1), o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + k * T.BYTES_PER_ELEMENT)); };
const pos = [], nor = [], ind = []; let base = 0;
const heroi = j.nodes.find((q) => q.name === 'HERO_iss');
for (const f of heroi.children) for (const p of j.meshes[j.nodes[f].mesh].primitives) { // a mesma ordem em que a página percorre o modelo
  const q = ler(p.attributes.POSITION); pos.push(q); nor.push(ler(p.attributes.NORMAL)); ind.push(Uint32Array.from(ler(p.indices), (i) => i + base)); base += q.length / 3;
}
const bytes = (l) => l.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
writeFileSync(join(tmp, 'e.bin'), Buffer.concat([Buffer.from(Uint32Array.of(base, ind.reduce((s, a) => s + a.length, 0)).buffer), ...bytes(pos), ...bytes(nor), ...bytes(ind)]));
execFileSync(process.env.CXX ?? 'c++', ['-O3', '-march=native', '-ffast-math', '-std=c++20', '-pthread', join(raiz, 'cpp/ferramentas/oclusao.cpp'), '-o', join(tmp, 'oclusao')], { stdio: 'inherit' });
execFileSync(join(tmp, 'oclusao'), [join(tmp, 'e.bin'), join(raiz, 'public/models/estacao-luz.bin')], { stdio: 'inherit' });
