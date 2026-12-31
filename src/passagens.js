// Previsão de passagens: SGP4 + posição do Sol + sombra da Terra.
// Módulo puro (sem DOM), usado pela página e pelos testes.
import {
  twoline2satrec, propagate, gstime, eciToEcf, ecfToLookAngles, geodeticToEcf,
  jday, sunPos, shadowFraction,
} from 'satellite.js';

const RAD = Math.PI / 180;
const DIA = 86_400_000;
export const RAIO_TERRA = 6378.137;

export const ALTURA_MINIMA = 10; // graus: abaixo disso, prédios e morros escondem
export const SOL_MAXIMO = -6;    // graus: fim do crepúsculo civil
const DURACAO_MINIMA = 30_000;   // ms: menos que isso ninguém acha a tempo
// Magnitude da Estação a 1000 km, com metade do disco iluminado.
const MAGNITUDE_PADRAO = -1.8;

export function lerTle(texto) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const itens = [];
  for (let i = 0; i + 2 < linhas.length; ) {
    const [nome, l1, l2] = [linhas[i], linhas[i + 1], linhas[i + 2]];
    if (l1?.startsWith('1 ') && l2?.startsWith('2 ')) {
      itens.push({ nome: nome.replace(/^0 /, '').trim(), l1, l2, id: l1.slice(2, 7).trim() });
      i += 3;
    } else i += 1;
  }
  return itens;
}

export const criarSatrec = (tle) => twoline2satrec(tle.l1, tle.l2);

/** Data de referência dos elementos orbitais, lida da linha 1 (ano com 2 dígitos + dia do ano). */
export function epocaTle(l1) {
  const aa = Number(l1.slice(18, 20));
  const ano = aa < 57 ? 2000 + aa : 1900 + aa;
  return Date.UTC(ano, 0, 1) + (Number(l1.slice(20, 32)) - 1) * DIA;
}

const observadorDe = ({ lat, lon, alt = 0 }) => ({
  latitude: lat * RAD, longitude: lon * RAD, height: alt,
});

export function alturaDoSol(ms, local) {
  const d = new Date(ms);
  const { rsun } = sunPos(jday(d));
  const g = gstime(d);
  const ecf = eciToEcf(rsun, g);
  const { lat, lon } = local;
  const [cx, cy, cz] = [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const n = Math.hypot(ecf.x, ecf.y, ecf.z);
  return Math.asin((ecf.x * cx + ecf.y * cy + ecf.z * cz) / n) / RAD;
}

/** Onde o satélite está no céu do observador: azimute e altura em graus, distância em km. */
export function olhar(satrec, ms, local) {
  const d = new Date(ms);
  const pv = propagate(satrec, d);
  if (!pv?.position) return null;
  const g = gstime(d);
  const a = ecfToLookAngles(observadorDe(local), eciToEcf(pv.position, g));
  return { az: ((a.azimuth / RAD) % 360 + 360) % 360, alt: a.elevation / RAD, dist: a.rangeSat, eci: pv.position, g };
}

function magnitude(o, ms, local) {
  // ângulo de fase Sol-satélite-observador
  const { rsun } = sunPos(jday(new Date(ms)));
  const ob = geodeticToEcf(observadorDe(local));
  const c = Math.cos(o.g), s = Math.sin(o.g);
  const obs = { x: ob.x * c - ob.y * s, y: ob.x * s + ob.y * c, z: ob.z };
  const v = { x: obs.x - o.eci.x, y: obs.y - o.eci.y, z: obs.z - o.eci.z };
  const cosF = (v.x * rsun.x + v.y * rsun.y + v.z * rsun.z)
    / (Math.hypot(v.x, v.y, v.z) * Math.hypot(rsun.x, rsun.y, rsun.z));
  const f = Math.acos(Math.max(-1, Math.min(1, cosF)));
  const fracao = Math.max(1e-3, (1 + Math.cos(f)) / 2);
  return MAGNITUDE_PADRAO + 5 * Math.log10(o.dist / 1000) - 2.5 * Math.log10(fracao / 0.5);
}

function cruzamento(f, a, b, passo = 250) {
  const fa = f(a) > 0;
  while (b - a > passo) {
    const m = (a + b) / 2;
    if ((f(m) > 0) === fa) a = m; else b = m;
  }
  return (a + b) / 2;
}

function maximo(f, a, b) {
  const r = (Math.sqrt(5) - 1) / 2;
  while (b - a > 500) {
    const c = b - r * (b - a), d = a + r * (b - a);
    if (f(c) > f(d)) b = d; else a = c;
  }
  return (a + b) / 2;
}

function detalhar(satrec, local, nasce, poe) {
  const alt = (t) => olhar(satrec, t, local)?.alt ?? -90;
  const culmina = maximo(alt, nasce, poe);
  const alturaMaxima = alt(culmina);
  if (alturaMaxima < ALTURA_MINIMA) return null;

  const estado = (t) => {
    const o = olhar(satrec, t, local);
    const iluminada = shadowFraction(sunPos(jday(new Date(t))).rsun, o.eci) < 0.5;
    return { ...o, iluminada, escuro: alturaDoSol(t, local) <= SOL_MAXIMO };
  };
  const aVista = (t) => { const e = estado(t); return e.iluminada && e.escuro && e.alt >= ALTURA_MINIMA ? 1 : -1; };

  const n = Math.max(40, Math.ceil((poe - nasce) / 5000));
  const pontos = [];
  for (let i = 0; i <= n; i++) {
    const t = nasce + ((poe - nasce) * i) / n;
    const e = estado(t);
    pontos.push({ t, az: e.az, alt: e.alt, iluminada: e.iluminada, visivel: e.iluminada && e.escuro && e.alt >= ALTURA_MINIMA });
  }

  // maior trecho contínuo em que dá para ver
  let melhor = null, ini = null;
  pontos.forEach((p, i) => {
    if (p.visivel && ini === null) ini = i;
    const acabou = ini !== null && (!p.visivel || i === n);
    if (acabou) {
      const fim = p.visivel ? i : i - 1;
      if (!melhor || fim - ini > melhor[1] - melhor[0]) melhor = [ini, fim];
      ini = null;
    }
  });

  let visivel = null;
  if (melhor && melhor[1] > melhor[0]) {
    const [a, b] = melhor;
    const inicio = a > 0 ? cruzamento(aVista, pontos[a - 1].t, pontos[a].t) : pontos[a].t;
    const fim = b < n ? cruzamento(aVista, pontos[b].t, pontos[b + 1].t) : pontos[b].t;
    if (fim - inicio >= DURACAO_MINIMA) {
      const pico = Math.min(fim, Math.max(inicio, culmina));
      const marco = (t) => { const o = olhar(satrec, t, local); return { t, az: o.az, alt: o.alt, dist: o.dist }; };
      const depois = estado(Math.min(poe, fim + 1000)), antes = estado(Math.max(nasce, inicio - 1000));
      let mag = Infinity;
      for (let i = a; i <= b; i++) mag = Math.min(mag, magnitude(olhar(satrec, pontos[i].t, local), pontos[i].t, local));
      visivel = {
        inicio: marco(inicio), pico: marco(pico), fim: marco(fim), mag,
        someNaSombra: !depois.iluminada, surgeDaSombra: !antes.iluminada,
      };
    }
  }

  const c = estado(culmina);
  return {
    nasce, culmina, poe, alturaMaxima, pontos, visivel,
    motivo: visivel ? null : !c.escuro ? 'dia' : 'sombra',
  };
}

/** Todas as passagens acima de 10° entre `de` e `de + dias`, em ordem. */
export function preverPassagens(satrec, local, de = Date.now(), dias = 10) {
  const alt = (t) => olhar(satrec, t, local)?.alt ?? -90;
  const passo = 45_000, fim = de + dias * DIA;
  const saida = [];
  let t = de;
  // se já está passando agora, volta até o nascer dela
  while (alt(t) > 0 && t > de - 1_800_000) t -= passo;
  let antes = alt(t), nasce = antes > 0 ? t : null;
  for (t += passo; t <= fim || nasce !== null; t += passo) {
    if (t > fim + 3_600_000) break;
    const agora = alt(t);
    if (antes <= 0 && agora > 0) nasce = cruzamento(alt, t - passo, t);
    if (antes > 0 && agora <= 0 && nasce !== null) {
      const p = detalhar(satrec, local, nasce, cruzamento(alt, t - passo, t));
      if (p && p.poe > de) saida.push(p);
      nasce = null;
    }
    antes = agora;
  }
  return saida;
}

const ROSA = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
export const direcao = (az) => ROSA[Math.round((((az % 360) + 360) % 360) / 45) % 8];

/** Raio (em radianos, no centro da Terra) do círculo onde o satélite aparece acima de `altura` graus. */
export const raioDeVisao = (altitudeKm, altura = ALTURA_MINIMA) =>
  Math.acos((RAIO_TERRA * Math.cos(altura * RAD)) / (RAIO_TERRA + altitudeKm)) - altura * RAD;
