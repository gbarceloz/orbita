import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sgp4, jday } from 'satellite.js';
import { ligarMotor, registrar, motor } from '../src/motor.js';
import { lerTle, criarSatrec } from '../src/passagens.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url));
const R = 6378.137, BASE = Date.UTC(2026, 11, 31, 14);
await ligarMotor(ler('../public/motor.wasm'));
const recs = ['starlink', 'science', 'weather', 'resource', 'oneweb', 'stations'].flatMap((g) => lerTle(ler(`../public/data/${g}.txt`).toString())).slice(0, 15900).map(criarSatrec);

test('o motor em C++ carrega', () => assert.ok(motor.pronto, String(motor.erro)));

test('SGP4 em C++ dá a mesma posição que o satellite.js', () => {
  const baixos = recs.map((r, i) => registrar(i, r, BASE));
  assert.ok(baixos.filter(Boolean).length > 8000);
  let pior = 0, piorV = 0, n = 0;
  for (const min of [0, 47.3, 1440, 14400, -3000]) {
    motor.c.orb_calcular(0, recs.length, min, min * 60);
    for (let i = 0; i < recs.length; i += 7) {
      if (!baixos[i]) continue;
      const ms = BASE + min * 60000, r = sgp4(recs[i], (jday(new Date(ms)) - recs[i].jdsatepoch - (recs[i].jdsatepochF ?? 0)) * 1440), j = i * 3;
      if (!r?.position) { assert.equal(motor.pos[j], 0); continue; }
      n++;
      pior = Math.max(pior, Math.hypot(motor.pos[j] * R - r.position.x, motor.pos[j + 1] * R - r.position.z, -motor.pos[j + 2] * R - r.position.y));
      piorV = Math.max(piorV, Math.hypot(motor.vel[j] * R - r.velocity.x, motor.vel[j + 1] * R - r.velocity.z, -motor.vel[j + 2] * R - r.velocity.y));
    }
  }
  console.log(`  ${n} posições comparadas; maior diferença: ${(pior * 1000).toFixed(2)} m e ${(piorV * 1000).toFixed(4)} m/s`);
  assert.ok(n > 5000 && pior < 0.005 && piorV < 0.00001);
});

test('a vizinhança acha as mesmas ligações que a busca exaustiva', () => {
  const { c, f } = motor, m = 3000; c.orb_calcular(0, recs.length, 0, 0); c.orb_agora(recs.length, 0);
  for (let i = 0; i < recs.length; i++) motor.tipo[i] = i < m ? 4 : 1;
  const [x, y, z] = [0, 1, 2].map((e) => f(c.orb_agora_ptr(e), recs.length)), alc = 0.04;
  const achou = c.rede_ligar(recs.length, 4, 1, 0, 0, 1.2, alc);
  let certo = 0; const cos = 1 - 1.2 * 1.2 / 2, dentro = (i) => x[i] / Math.hypot(x[i], y[i], z[i]) >= cos;
  for (let i = 0; i < m; i++) if (dentro(i)) for (let j = i + 1; j < m; j++) if (dentro(j)) { const d = Math.hypot(x[i] - x[j], y[i] - y[j], z[i] - z[j]); if (d < alc && d > 0.0004) certo++; }
  assert.ok(certo > 100 && Math.abs(achou - certo) <= certo * 0.02, `${achou} contra ${certo}`);
});

test('o fluido conserva volume e se acalma sozinho', () => {
  const { c } = motor, t = c.flu_tamanho(160, 92); assert.equal(t, 160092);
  c.flu_soprar(0.5, 0.5, 2, 0, 0.08, 1, 0.5);
  let e = 0, maxi = 0; for (let i = 0; i < 60; i++) { e = c.flu_passo(1 / 60, 0.5, 0.1); maxi = Math.max(maxi, e); assert.ok(Number.isFinite(e)); }
  for (let i = 0; i < 1500; i++) e = c.flu_passo(1 / 60, 0.5, 0.1);
  assert.ok(maxi > 0 && e < maxi * 0.02);
});

test('as partículas se juntam no alvo e voltam depois de espalhadas', () => {
  const { c, f } = motor, n = 4000, s = f(c.poe_saida(), n * 4); c.poe_nascer(n);
  for (let e = 0; e < 3; e++) f(c.poe_alvo(e), n).fill(e === 2 ? 0 : 0.3);
  const longe = () => { let d = 0; for (let i = 0; i < n; i++) d += Math.hypot(s[i * 4] - 0.3, s[i * 4 + 1] - 0.3); return d / n; };
  const passos = (k) => { for (let i = 0; i < k; i++) c.poe_passo(n, 1 / 60, i / 60, 1, 0, 9, 9, 0, 0, 0.2); };
  passos(400); assert.ok(longe() < 0.02);
  c.poe_estourar(n, 0.2, 0.25, 2); passos(8); assert.ok(longe() > 0.05); passos(500); assert.ok(longe() < 0.02);
});

test('a bola cai onde foi mirada', () => {
  const { c, f } = motor, b = f(c.cor_bola(), 12);
  for (const [x, z, g] of [[0, 52, 0], [20, -30, 0.25], [-15, 10, -0.2]]) {
    b.set([5, 0.22, -4, 0, 0, 0, 0, 0]); const dur = 2; c.cor_chutar(x, z, dur, g);
    for (let i = 0; i < 122 && !b[7]; i++) c.cor_voar(1 / 60);
    assert.ok(Math.hypot(b[0] - x, b[2] - z) < 1.5, `${b[0]} ${b[2]} contra ${x} ${z}`);
  }
});
