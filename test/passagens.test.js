import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerTle, criarSatrec, preverPassagens, epocaTle, direcao, alturaDoSol, raioDeVisao } from '../src/passagens.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const tles = lerTle(ler('./stations-2026-12-31.tle'));
const iss = criarSatrec(tles.find((t) => t.id === '25544'));
const ref = JSON.parse(ler('./referencia-skyfield.json'));
const DE = Date.UTC(2026, 11, 31, 14);

for (const [cidade, r] of Object.entries(ref)) {
  test(`passagens em ${cidade} batem com o Skyfield`, () => {
    const nossas = preverPassagens(iss, r, DE, 10);
    // passagens cujo máximo encosta nos 10° podem cair de um lado ou de outro
    const claras = r.p.filter((p) => p.alt > 10.5);
    let piorT = 0, piorAlt = 0, piorVis = 0, visiveis = 0;
    for (const p of claras) {
      const n = nossas.find((x) => Math.abs(x.culmina / 1000 - p.pico) < 60);
      assert.ok(n, `faltou a passagem de ${new Date(p.pico * 1000).toISOString()}`);
      piorT = Math.max(piorT, Math.abs(n.culmina / 1000 - p.pico));
      piorAlt = Math.max(piorAlt, Math.abs(n.alturaMaxima - p.alt));
      const curta = p.vis && p.vis[1] - p.vis[0] < 35; // a página descarta janelas de menos de 30 s
      if (!curta) assert.equal(!!n.visivel, !!p.vis, `visibilidade em ${new Date(p.pico * 1000).toISOString()}`);
      if (p.vis && n.visivel) {
        visiveis++;
        piorVis = Math.max(piorVis, Math.abs(n.visivel.inicio.t / 1000 - p.vis[0]), Math.abs(n.visivel.fim.t / 1000 - p.vis[1]));
      }
    }
    console.log(`  ${cidade}: ${claras.length} passagens (${visiveis} visíveis), diferença máxima: pico ${piorT.toFixed(1)} s, altura ${piorAlt.toFixed(2)}°, janela visível ${piorVis.toFixed(1)} s`);
    assert.ok(nossas.length >= claras.length && nossas.length <= r.p.length + 1);
    assert.ok(piorT < 5 && piorAlt < 0.5 && piorVis < 15);
  });
}

test('lê TLE com e sem linha em branco e ignora lixo', () => {
  assert.equal(tles.length, 11);
  assert.deepEqual(lerTle('erro 403\n\n'), []);
  assert.deepEqual(lerTle(''), []);
});
test('época do TLE', () => {
  assert.equal(new Date(epocaTle(tles[0].l1)).toISOString().slice(0, 16), '2026-12-30T20:38');
});
test('direções em português', () => {
  assert.deepEqual([0, 44, 90, 225, 359, -45].map(direcao), ['norte', 'nordeste', 'leste', 'sudoeste', 'norte', 'noroeste']);
});
test('Sol alto ao meio-dia e abaixo do horizonte à meia-noite em São Paulo', () => {
  assert.ok(alturaDoSol(Date.UTC(2026, 11, 31, 15), ref.sp) > 80);
  assert.ok(alturaDoSol(Date.UTC(2026, 11, 31, 3), ref.sp) < -30);
});
test('círculo de visão da Estação tem ~1.400 km de raio', () => {
  const km = raioDeVisao(420) * 6371;
  assert.ok(km > 1300 && km < 1500, String(km));
});
