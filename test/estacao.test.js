import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ligarMotor, motor } from '../src/motor.js';
import { lerOrb, montarOrb } from '../src/formato.js';
import { FICHAS } from '../src/fichas.js';
import { DETALHES } from '../src/detalhes.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url));
await ligarMotor(ler('../public/motor.wasm'));
const cru = gunzipSync(ler('../public/models/estacao.orb')), buf = cru.buffer.slice(cru.byteOffset, cru.byteOffset + cru.length), orb = lerOrb(buf), m = montarOrb(orb);

test('o modelo da Estação abre inteiro, com a luz de cada vértice', () => {
  assert.equal(buf.byteLength - orb.fim, m.nv); assert.ok(m.pecas.length > 60 && m.ind.length / 3 > 150000);
  assert.ok(m.ind.every((i) => i < m.nv)); assert.ok(m.pos.every(Number.isFinite));
  const solto = m.pecas.filter((p) => p.g !== 'foguete'), larg = Math.max(...solto.map((p) => p.max[2])) - Math.min(...solto.map((p) => p.min[2]));
  assert.ok(Math.abs(larg - 109) < 2, `a viga mede 109 m de ponta a ponta; o modelo tem ${larg.toFixed(1)}`);
});

test('toda peça que chega tem ficha e chamadas que caem em cima dela', () => {
  const ids = orb.ordem.filter((g) => g !== 'foguete'); assert.deepEqual(Object.keys(FICHAS), ids); assert.deepEqual(Object.keys(DETALHES), ids);
  for (const [g, l] of Object.entries(DETALHES)) for (const [n, x, y, z, texto] of l) {
    const p = m.pecas.find((q) => q.n === n); assert.ok(p && p.g === g, `${g}: ${n}`); assert.ok(l.length <= 3 && texto.length < 34);
    const q = [0, 1, 2].map((e) => p.de[e] + p.giro[e] * x + p.giro[3 + e] * y + p.giro[6 + e] * z);
    q.forEach((c, e) => assert.ok(c > p.min[e] - 0.5 && c < p.max[e] + 0.5, `${n}, ${texto}: ${c.toFixed(1)} fora de ${p.min[e].toFixed(1)} a ${p.max[e].toFixed(1)}`));
  }
});

test('os traços em C++ saem emendados e sobre as quinas do modelo', () => {
  const { c, f } = motor;
  for (const g of orb.geos.slice(0, 6)) {
    f(c.tra_pontos(), g.pos.length).set(g.pos); new Uint16Array(motor.mem, c.tra_indices(), g.ind.length).set(g.ind);
    const n = c.tra_extrair(g.pos.length / 3, g.ind.length, Math.cos(0.6), 0.35), s = f(c.tra_saida(), n * 12); assert.ok(n > 100);
    const pontos = new Set(); for (let i = 0; i < g.pos.length; i += 3) pontos.add([0, 1, 2].map((e) => g.pos[i + e].toFixed(2)).join());
    let fora = 0; for (let i = 0; i < n; i++) { const a = i * 12; if (!pontos.has([0, 1, 2].map((e) => s[a + e].toFixed(2)).join())) fora++; const d = Math.hypot(s[a] - s[a + 6], s[a + 1] - s[a + 7], s[a + 2] - s[a + 8]); assert.ok(Math.abs(s[a + 9] - s[a + 3] - d) < 0.02, 'comprimento ao longo do traço'); }
    assert.ok(fora < n * 0.02, `${fora} de ${n} fora das quinas`);
  }
});

test('a peça vai da vitrine ao encaixe e para exatamente no lugar', () => {
  const { c, f } = motor, P = f(c.mon_pecas(), 16), Z = f(c.mon_vitrines(), 16), S = f(c.mon_saida(), 16), c0 = [10, 2, -5], vit = [60, 40, 90];
  P.set([...c0, 4, 30, 10, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]); Z.set([...c0, 0, ...vit, 0.5, 0, 1, 0, 1, 0, 0.6, 0, 0.8]);
  const lugar = (T) => { c.mon_passo(1, 0.016, T, 0, 0, 0, 500, 0, 0, -1, 0, 9); return [0, 1, 2].map((l) => S[l * 4] * c0[0] + S[l * 4 + 1] * c0[1] + S[l * 4 + 2] * c0[2] + S[l * 4 + 3]); };
  const longe = (a, b) => Math.hypot(...a.map((q, e) => q - b[e]));
  assert.ok(longe(lugar(0.35), vit) < 0.01, 'na vitrine'); assert.ok(Math.abs(Math.hypot(S[0], S[4], S[8]) - 0.5) < 1e-3, 'no tamanho da vitrine');
  let antes = lugar(0.36); for (let T = 0.37; T < 1.02; T += 0.005) { const q = lugar(T); assert.ok(longe(q, antes) < 6, `salto em ${T}`); antes = q; }
  assert.ok(longe(lugar(1), c0) < 1e-3, 'encaixada'); [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((q, i) => assert.ok(Math.abs(S[Math.floor(i / 3) * 4 + (i % 3)] - q) < 1e-4, 'alinhada'));
  Z[3] = 1; assert.ok(longe(lugar(5), vit) < 0.01, 'tocada, volta para a vitrine');
});
