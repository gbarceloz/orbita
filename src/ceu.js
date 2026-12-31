// O trajeto real da passagem desenhado sobre o horizonte.
const HORIZONTE = 0.825; // onde fica a linha do horizonte na foto (0 = topo)
const PROPORCAO = 2528 / 1060;
const PONTOS = [['N', 'norte'], ['NE', 'nordeste'], ['L', 'leste'], ['SE', 'sudeste'], ['S', 'sul'], ['SO', 'sudoeste'], ['O', 'oeste'], ['NO', 'noroeste']];
const NS = 'http://www.w3.org/2000/svg';
const el = (nome, at = {}, texto) => {
  const e = document.createElementNS(NS, nome);
  for (const k in at) e.setAttribute(k, at[k]);
  if (texto != null) e.textContent = texto;
  return e;
};

export class Ceu {
  constructor(svg) {
    this.svg = svg;
    new ResizeObserver(() => this.desenhar()).observe(svg);
  }

  mostrar(passagem, hora) { this.p = passagem; this.hora = hora; this.desenhar(); this.animar(); }

  desenhar() {
    const { svg, p } = this;
    const L = svg.clientWidth, A = svg.clientHeight;
    if (!L || !A) return;
    svg.setAttribute('viewBox', `0 0 ${L} ${A}`);
    svg.replaceChildren();
    if (!p) return;
    const estreito = L < 700;
    // a foto usa object-fit: cover ancorada embaixo
    const altFoto = Math.max(A, L / PROPORCAO);
    const chao = A - (1 - HORIZONTE) * altFoto, topo = estreito ? 46 : 54;

    // azimute sem o salto de 360° → 0°
    let volta = 0, antes = null;
    const pts = p.pontos.map((q) => {
      if (antes !== null) { if (q.az - antes > 180) volta -= 360; else if (q.az - antes < -180) volta += 360; }
      antes = q.az;
      return { ...q, u: q.az + volta };
    });
    const us = pts.map((q) => q.u), min = Math.min(...us), max = Math.max(...us);
    const centro = (min + max) / 2, vao = Math.min(360, Math.max(estreito ? 120 : 190, (max - min) * 1.3 + 30));
    const X = (u) => L / 2 + ((u - centro) / vao) * L;
    const Y = (alt) => chao - (Math.max(alt, 0) / 90) * (chao - topo);
    this.X = X; this.Y = Y; this.pts = pts;

    for (const a of [30, 60, 90]) {
      svg.append(el('line', { x1: 0, x2: L, y1: Y(a), y2: Y(a), class: 'grade' }));
      svg.append(el('text', { x: L - 12, y: Y(a) - 7, class: 'grau', 'text-anchor': 'end' }, a === 90 ? 'bem acima de você' : `${a}°`));
    }
    for (let k = Math.ceil((centro - vao / 2) / 45); k * 45 <= centro + vao / 2; k++) {
      const x = X(k * 45), nome = PONTOS[((k % 8) + 8) % 8];
      if (x < 24 || x > L - 24) continue;
      svg.append(el('line', { x1: x, x2: x, y1: chao - 5, y2: chao + 5, class: 'marca' }));
      svg.append(el('text', { x, y: chao + 25, class: k % 2 ? 'cardeal' : 'cardeal forte', 'text-anchor': 'middle' }, estreito || vao > 300 ? nome[0] : nome[1]));
    }

    const caminho = (lista) => lista.map((q, i) => `${i ? 'L' : 'M'}${X(q.u).toFixed(1)} ${Y(q.alt).toFixed(1)}`).join('');
    svg.append(el('path', { d: caminho(pts), class: 'invisivel' }));
    const v = p.visivel;
    this.trecho = null;
    if (!v) return;
    const em = (t) => { // interpola a posição num instante
      const i = Math.max(1, pts.findIndex((q) => q.t >= t)), a = pts[i - 1], b = pts[i], f = (t - a.t) / (b.t - a.t);
      return { t, u: a.u + (b.u - a.u) * f, alt: a.alt + (b.alt - a.alt) * f };
    };
    this.em = em;
    const ini = em(v.inicio.t), fim = em(v.fim.t), pico = em(v.pico.t);
    const vis = [ini, ...pts.filter((q) => q.t > ini.t && q.t < fim.t), fim];
    svg.append(el('path', { d: caminho(vis), class: 'halo' }));
    this.trecho = el('path', { d: caminho(vis), class: 'visivel', pathLength: 1 });
    svg.append(this.trecho);

    const paraDireita = fim.u >= ini.u;
    const etiqueta = (q, linhas, lado) => {
      const x = X(q.u), y = Y(q.alt);
      svg.append(el('circle', { cx: x, cy: y, r: 5, class: 'no' }));
      const larg = Math.max(...linhas.map((s) => s.length)) * (estreito ? 7.4 : 8.4) + 16;
      if (lado === 'start' && x + larg > L) lado = 'end';
      else if (lado === 'end' && x - larg < 0) lado = 'start';
      if (lado === 'middle' && (x - larg / 2 < 0 || x + larg / 2 > L)) lado = x < L / 2 ? 'start' : 'end';
      const dx = lado === 'start' ? 14 : lado === 'end' ? -14 : 0;
      const g = el('text', { x: x + dx, y: lado === 'middle' ? y - 36 : y - 8, 'text-anchor': lado, class: 'etiqueta' });
      linhas.forEach((s, i) => g.append(el('tspan', { x: x + dx, dy: i ? 19 : 0, class: i ? '' : 'hora' }, s)));
      svg.append(g);
    };
    const [antesLado, depoisLado] = paraDireita ? ['end', 'start'] : ['start', 'end'];
    etiqueta(ini, [this.hora(v.inicio.t), v.surgeDaSombra ? 'sai da sombra' : 'aparece'], antesLado);
    etiqueta(fim, [this.hora(v.fim.t), v.someNaSombra ? 'apaga na sombra' : 'desaparece'], depoisLado);
    if (Math.min(pico.t - ini.t, fim.t - pico.t) > 35_000) etiqueta(pico, [this.hora(v.pico.t), `${Math.round(v.pico.alt)}° de altura`], 'middle');
    this.astro = el('circle', { r: 7, class: 'astro' });
    svg.append(this.astro);
    this.colocar(1);
  }

  colocar(f) {
    if (!this.astro) return;
    const v = this.p.visivel, q = this.em(v.inicio.t + (v.fim.t - v.inicio.t) * f);
    this.astro.setAttribute('cx', this.X(q.u));
    this.astro.setAttribute('cy', this.Y(q.alt));
    this.trecho.style.strokeDasharray = f < 1 ? this.fracao(f) : '';
  }

  fracao(f) { // comprimento percorrido até o instante f, para revelar o traço junto com o astro
    const total = this.trecho.getTotalLength();
    const alvoX = +this.astro.getAttribute('cx'), alvoY = +this.astro.getAttribute('cy');
    let a = 0, melhor = 0, d = Infinity;
    for (let i = 0; i <= 90; i++) { a = (total * i) / 90; const p = this.trecho.getPointAtLength(a); const e = Math.hypot(p.x - alvoX, p.y - alvoY); if (e < d) { d = e; melhor = i / 90; } }
    return `${melhor} 1`;
  }

  animar() {
    cancelAnimationFrame(this.q);
    if (!this.p?.visivel || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let ini;
    const passo = (t) => {
      ini ??= t;
      const f = Math.min(1, (t - ini) / 5000);
      this.colocar(f);
      if (f < 1) this.q = requestAnimationFrame(passo);
    };
    this.q = requestAnimationFrame(passo);
  }
}
