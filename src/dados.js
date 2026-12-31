// Elementos orbitais: CelesTrak ao vivo, depois um espelho público, depois a cópia que vem com a página.
import { lerTle, epocaTle } from './passagens.js';

export const GRUPOS = [
  { id: 'stations', tipo: 'estacao' },
  { id: 'science', tipo: 'ciencia' },
  { id: 'weather', tipo: 'terra' },
  { id: 'resource', tipo: 'terra' },
  { id: 'geo', tipo: 'geo' },
  { id: 'oneweb', tipo: 'internet' },
  { id: 'starlink', tipo: 'internet' },
];

export const fontes = (g) => [
  `https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=tle`,
  `https://raw.githubusercontent.com/astrion-tech/celestrak-mirror/main/tle/${g}.tle`,
  `./data/${g}.txt`,
];

const NOMES = ['CelesTrak', 'espelho do CelesTrak', 'cópia da página'];
const VALIDADE = 6 * 3600_000; // o CelesTrak pede que ninguém baixe o mesmo grupo à toa
const fora = new Set();        // fontes que já falharam nesta visita

async function comCache(url) {
  let cache = null;
  try { cache = await caches.open('orbita-tle'); } catch { /* sem Cache API neste contexto */ }
  const guardado = await cache?.match(url);
  if (guardado && Date.now() - Number(guardado.headers.get('x-em')) < VALIDADE) return guardado.text();
  const r = await fetch(url, { signal: AbortSignal.timeout(url.includes('starlink') ? 20_000 : 7000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const txt = await r.text();
  if (!lerTle(txt).length) throw new Error('resposta sem satélites');
  try { await cache?.put(url, new Response(txt, { headers: { 'x-em': String(Date.now()) } })); } catch { /* cota cheia */ }
  return txt;
}

export async function carregarLocal(grupo) {
  const r = await fetch(fontes(grupo)[2]);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { itens: lerTle(await r.text()), fonte: NOMES[2] };
}

/** Tenta as fontes na ordem; `aoVivo` evita cair na cópia local. */
export async function carregarGrupo(grupo, { aoVivo = false } = {}) {
  const urls = fontes(grupo);
  for (let i = 0; i < (aoVivo ? 2 : 3); i++) {
    if (fora.has(i)) continue;
    try {
      if (i === 2) return await carregarLocal(grupo);
      return { itens: lerTle(await comCache(urls[i])), fonte: NOMES[i] };
    } catch { fora.add(i); }
  }
  return null;
}

export const ehIss = (s) => s.id === '25544';

export function maisNovo(a, b) {
  if (!a) return b;
  if (!b) return a;
  return epocaTle(b.l1) >= epocaTle(a.l1) ? b : a;
}
