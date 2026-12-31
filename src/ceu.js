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
  constructor(svg, tela) {
    this.svg = svg; this.tela = tela; this.ctx = tela.getContext('2d');
    this.f = 1; this.noite = 0;
    this.brilho = this.halo();
    new ResizeObserver(() => { this.estrelas(); this.desenhar(); }).observe(svg);
  }

  halo() { // o clarão da Estação, desenhado uma vez
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.05, '#fffaf0'); g.addColorStop(0.12, 'rgba(255,222,184,.5)'); g.addColorStop(0.35, 'rgba(255,196,150,.12)'); g.addColorStop(1, 'rgba(255,185,138,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[256, 2.2], [2.2, 256]]) { const r = w > h ? x.createLinearGradient(0, 0, 256, 0) : x.createLinearGradient(0, 0, 0, 256); r.addColorStop(0.1, 'rgba(255,230,205,0)'); r.addColorStop(0.5, 'rgba(255,244,230,.75)'); r.addColorStop(0.9, 'rgba(255,230,205,0)'); x.fillStyle = r; x.fillRect(128 - w / 2, 128 - h / 2, w, h); }
    return c;
  }

  estrelas() {
    const L = this.svg.clientWidth, A = this.svg.clientHeight, d = Math.min(devicePixelRatio, 1.5);
    if (!L || !A) return;
    this.L = L; this.A = A; this.d = d;
    this.tela.width = L * d; this.tela.height = A * d;
    let k = 41; const acaso = () => (k = (k * 16807) % 2147483647) / 2147483647;
    // três camadas que cintilam fora de compasso: sai mais barato que desenhar estrela por estrela
    this.camadas = [0, 1, 2].map(() => {
      const c = document.createElement('canvas'); c.width = L * d; c.height = A * d;
      const x = c.getContext('2d'); x.scale(d, d);
      const n = Math.round((L * A) / 5200);
      for (let i = 0; i < n; i++) {
        const y = acaso() ** 1.25 * A * 0.84, r = 0.35 + acaso() ** 9 * 1.5;
        x.globalAlpha = (0.25 + acaso() * 0.75) * (1 - (y / A) ** 3);
        x.fillStyle = acaso() > 0.75 ? '#ffe3c8' : '#dfe6ff';
        x.beginPath(); x.arc(acaso() * L, y, r, 0, 7); x.fill();
      }
      return c;
    });
  }

  mostrar(passagem, hora) { this.p = passagem; this.hora = hora; this.desenhar(); }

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
    const chao = A - (1 - HORIZONTE) * altFoto, topo = estreito ? A * 0.36 : 96;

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
    this.trecho = this.q = null;
    if (!v) return;
    const em = (t) => { // interpola a posição num instante
      const i = Math.max(1, pts.findIndex((q) => q.t >= t)), a = pts[i - 1], b = pts[i], f = (t - a.t) / (b.t - a.t);
      return { t, u: a.u + (b.u - a.u) * f, alt: a.alt + (b.alt - a.alt) * f };
    };
    this.em = em;
    const ini = em(v.inicio.t), fim = em(v.fim.t), pico = em(v.pico.t);
    const vis = [ini, ...pts.filter((q) => q.t > ini.t && q.t < fim.t), fim];
    this.aura = el('path', { d: caminho(vis), class: 'halo' }); svg.append(this.aura);
    this.trecho = el('path', { d: caminho(vis), class: 'visivel' });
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
    this.vis = vis;
    this.rotulos = [...svg.querySelectorAll('.etiqueta, .no')];
    this.colocar(this.f);
  }

  /** Leva a Estação até a fração f do trecho visível. */
  colocar(f) {
    this.f = f;
    if (!this.trecho || !this.p?.visivel) return;
    const v = this.p.visivel;
    this.q = this.em(v.inicio.t + (v.fim.t - v.inicio.t) * f);
    // o traço é revelado pela posição na horizontal do tempo: cada ponto guarda seu instante
    const passados = this.vis.filter((p) => p.t < this.q.t);
    const pts = [...passados, this.q];
    const d = pts.length > 1 ? pts.map((p, i) => `${i ? 'L' : 'M'}${this.X(p.u).toFixed(1)} ${this.Y(p.alt).toFixed(1)}`).join('') : '';
    this.trecho.setAttribute('d', d); this.aura.setAttribute('d', d);
  }

  /** Um quadro do céu. noite: 0 = entardecer, 1 = olhos acostumados ao escuro. */
  quadro(t, noite, aparece) {
    const dt = Math.min(0.05, t - (this.tAntes ?? t)); this.tAntes = t;
    const { ctx: x, d } = this;
    if (!this.camadas) return;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.tela.width, this.tela.height);
    const base = 0.22 + noite * 0.78;
    this.camadas.forEach((c, i) => { x.globalAlpha = base * (0.68 + 0.32 * Math.sin(t * (0.8 + i * 0.37) + i * 2.1)); x.drawImage(c, 0, 0); });
    x.setTransform(d, 0, 0, d, 0, 0); this.cadentes(x, dt);
    if (!this.q || aparece < 0.01) { x.globalAlpha = 1; return; }
    const X = this.X(this.q.u), Y = this.Y(this.q.alt), v = this.p.visivel;
    // perto das pontas ela acende e apaga, como na sombra da Terra
    const ponta = Math.min(1, this.f / 0.05, v.someNaSombra ? (1 - this.f) / 0.06 : 1);
    const tam = (this.L < 700 ? 110 : 170) * (0.72 + 0.28 * Math.max(0, ponta)) * (1 + Math.sin(t * 3.1) * 0.02);
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = aparece * (0.25 + 0.75 * Math.max(0, ponta));
    x.drawImage(this.brilho, X - tam / 2, Y - tam / 2, tam, tam);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  }

  /** Em que ponto do trecho visível (0..1) está a posição horizontal x da tela? */
  fracao(x) {
    const v = this.p?.visivel; if (!v || !this.em) return null;
    let melhor = 0, d = 1e9;
    for (let i = 0; i <= 160; i++) { const e = Math.abs(this.X(this.em(v.inicio.t + (v.fim.t - v.inicio.t) * (i / 160)).u) - x); if (e < d) { d = e; melhor = i / 160; } }
    return melhor;
  }
  riscar(x, y) { (this.riscos ??= []).push({ x, y, t: 0, a: 0.35 + Math.random() * 0.4, l: Math.random() > 0.5 ? 1 : -1 }); if (this.riscos.length > 6) this.riscos.shift(); }
  cadentes(x, dt) { // estrelas cadentes que a pessoa pede com um toque
    if (!this.riscos?.length) return;
    x.globalCompositeOperation = 'lighter';
    for (const r of this.riscos) {
      r.t += dt / 0.9; const k = 1 - (1 - Math.min(1, r.t)) ** 2, c = Math.min(this.L * 0.45, 460), X = r.x + r.l * Math.cos(r.a) * c * k, Y = r.y + Math.sin(r.a) * c * k, w = 150 * Math.sin(Math.PI * Math.min(1, r.t));
      const x0 = X - r.l * Math.cos(r.a) * w, y0 = Y - Math.sin(r.a) * w, g = x.createLinearGradient(x0, y0, X, Y); g.addColorStop(0, 'rgba(150,175,255,0)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      x.strokeStyle = g; x.globalAlpha = Math.sin(Math.PI * Math.min(1, r.t)); x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(X, Y); x.stroke();
    }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; this.riscos = this.riscos.filter((r) => r.t < 1);
  }

  /** Repete a passagem inteira em 6 segundos. */
  animar(aoFim) { this.tocando = { ini: null, aoFim }; }
  tocar(agora) {
    const a = this.tocando;
    if (!a) return false;
    a.ini ??= agora;
    const f = Math.min(1, (agora - a.ini) / 6000);
    this.colocar(f);
    if (f >= 1) { this.tocando = null; a.aoFim?.(); }
    return true;
  }
}
