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

const DT = 1 / 60;
function cena(n) { // n grupos de uma peça só, em lugares conhecidos
  const { c, f } = motor, P = f(c.mon_pecas(), n * 16), Z = f(c.mon_vitrines(), n * 20), S = f(c.mon_saida(), n * 16), PR = f(c.mon_progresso(), n), lugar = (g) => [g * 9, 2, -5];
  for (let g = 0; g < n; g++) { P.set([...lugar(g), 4, 30, 10, 0, 1, 0, 1, g, 0, 0, 0, 0, 0], g * 16); Z.set([...lugar(g), 0, 60, 40, 90, 0.5, 0, 1, 0, 1, 0, 0.6, 0, 0.8, 80, 0, 0, 0], g * 20); }
  const passo = (vez, salta = 0) => { c.mon_ritmo(n, vez, DT, 1, salta); c.mon_passo(n, DT, 0, 0, 0, 500, 0, 0, -1, 0, 9); };
  const onde = (g) => { const p = lugar(g), m = g * 16; return [0, 1, 2].map((l) => S[m + l * 4] * p[0] + S[m + l * 4 + 1] * p[1] + S[m + l * 4 + 2] * p[2] + S[m + l * 4 + 3]); };
  return { S, Z, PR, passo, onde, lugar };
}
const longe = (a, b) => Math.hypot(...a.map((q, e) => q - b[e]));

test('a peça descansa na vitrine, segue sem saltos e encaixa exatamente no lugar', () => {
  const { S, Z, passo, onde, lugar } = cena(3); passo(0, 1);
  for (let i = 0; i < 120; i++) passo(1);
  assert.ok(longe(onde(1), [60, 40, 90]) < 0.05, 'na vitrine'); assert.ok(Math.abs(Math.hypot(S[16], S[20], S[24]) - 0.5) < 1e-3, 'no tamanho da vitrine');
  const parada = onde(1); for (let i = 0; i < 60; i++) passo(1); assert.ok(longe(onde(1), parada) < 0.05, 'parar de rolar não congela a peça no meio do caminho');
  let antes = onde(1), maior = 0; for (let i = 0; i < 150; i++) { passo(2); const q = onde(1); maior = Math.max(maior, longe(q, antes)); antes = q; }
  assert.ok(maior < 4.5, `maior passo em um quadro: ${maior.toFixed(1)} m`); assert.ok(longe(onde(1), lugar(1)) < 1e-3, 'encaixada');
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((q, i) => assert.ok(Math.abs(S[16 + Math.floor(i / 3) * 4 + (i % 3)] - q) < 1e-4, 'alinhada'));
  Z[20 + 3] = 1; passo(2); assert.ok(longe(onde(1), [60, 40, 90]) < 0.05, 'tocada, volta para a vitrine');
});

test('rolar depressa, voltar ou mudar de ideia nunca faz uma peça saltar', () => {
  const n = 12, { S, PR, passo, onde } = cena(n); passo(0, 1); let s = 7, vez = 0, maior = 0; const antes = Array.from({ length: n }, () => null);
  for (let i = 0; i < 3000; i++) {
    if (i % 5 === 0) { s = (s * 16807) % 2147483647; vez = Math.max(0, Math.min(n, vez + (s % 5) - 2)); }
    passo(vez); for (let g = 1; g < n; g++) { const q = S[g * 16 + 12] > 0.05 && PR[g] > 0.03 ? onde(g) : null; if (q && antes[g]) maior = Math.max(maior, longe(q, antes[g])); antes[g] = q; }
  }
  assert.ok(maior < 14, `maior passo em um quadro: ${maior.toFixed(1)} m`); for (let i = 0; i < 240; i++) passo(n); assert.ok(PR.subarray(0, n).every((p) => p === 1), 'no fim, todas encaixadas');
});
