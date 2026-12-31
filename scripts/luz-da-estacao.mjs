// Lê blender/estacao-pecas.bin (feito por blender/estacao.py), mede em C++ a luz ambiente que chega a cada vértice
// e grava public/models/estacao.orb, comprimido. Só é preciso rodar quando o modelo mudar. Pede um compilador C++.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { lerOrb, montarOrb } from '../src/formato.js';

const raiz = new URL('..', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'luz-'));
const b = readFileSync(join(raiz, 'blender/estacao-pecas.bin')), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), m = montarOrb(lerOrb(buf));
const nv = m.pecas.filter((p) => p.g !== 'foguete').reduce((s, p) => Math.max(s, p.v0 + p.nv), 0), nor = Float32Array.from({ length: nv * 3 }, (_, i) => m.nor[Math.floor(i / 3) * 4 + (i % 3)] / 127);
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
writeFileSync(join(tmp, 'e.bin'), Buffer.concat([bytes(Uint32Array.of(nv, m.corte)), bytes(m.pos.subarray(0, nv * 3)), bytes(nor), bytes(m.ind.subarray(0, m.corte))]));
execFileSync(process.env.CXX ?? 'c++', ['-O3', '-march=native', '-ffast-math', '-std=c++20', '-pthread', join(raiz, 'cpp/ferramentas/oclusao.cpp'), '-o', join(tmp, 'oclusao')], { stdio: 'inherit' });
execFileSync(join(tmp, 'oclusao'), [join(tmp, 'e.bin'), join(tmp, 'luz.bin'), '160'], { stdio: 'inherit' });
const luz = Buffer.from(readFileSync(join(tmp, 'luz.bin')).map((v) => v & 0xf8)), final = gzipSync(Buffer.concat([b, luz, Buffer.alloc(m.nv - nv, 255)]), { level: 9 });
writeFileSync(join(raiz, 'public/models/estacao.orb'), final); console.log(`estacao.orb: ${Math.round(final.length / 1024)} KB`);
