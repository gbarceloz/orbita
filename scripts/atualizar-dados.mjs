// Baixa os elementos orbitais usados como reserva quando a rede do visitante falha.
import { writeFile, mkdir } from 'node:fs/promises';
import { GRUPOS, fontes } from '../src/dados.js';
import { lerTle } from '../src/passagens.js';

const pasta = new URL('../public/data/', import.meta.url);
await mkdir(pasta, { recursive: true });
for (const g of GRUPOS) {
  let ok = false;
  for (const url of fontes(g.id).slice(0, 2)) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      const txt = await r.text();
      const n = lerTle(txt).length;
      if (!r.ok || !n) throw new Error(`HTTP ${r.status}, ${n} satélites`);
      await writeFile(new URL(`${g.id}.txt`, pasta), txt.replace(/[ \t\r]+$/gm, ''));
      console.log(`${g.id}: ${n} satélites de ${new URL(url).host}`);
      ok = true; break;
    } catch (e) { console.warn(`${g.id}: ${new URL(url).host} falhou (${e.message})`); }
  }
  if (!ok) process.exitCode = 1;
}
await writeFile(new URL('gerado.json', pasta), JSON.stringify({ em: new Date().toISOString() }));
