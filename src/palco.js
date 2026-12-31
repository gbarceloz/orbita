// O palco: uma cena só, filmada por uma câmera que o scroll dirige.
// Cada capítulo da página devolve uma "tomada"; entre dois capítulos as tomadas se misturam.
import * as THREE from 'three';
import { Globo, TIPOS } from './globo.js';
import { criarEstacaoDePerto } from './holograma.js';
import { criarSol, criarCupula, criarSombra, criarNuvens } from './cenario.js';
import { criarAcabamento } from './acabamento.js';
import { criarNevoa } from './nevoa.js';
import { criarLigacoes } from './ligacoes.js';
import { criarLetreiro } from './letreiro.js';
import { motor } from './motor.js';
import { criarTrilha, criarAurora, criarCadentes, criarPoeira } from './efeitos.js';

const RAD = Math.PI / 180;
const { clamp, lerp } = THREE.MathUtils;
const V = () => new THREE.Vector3();
const rampa = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const janela = (a, b, c, d, x) => rampa(a, b, x) * (1 - rampa(c, d, x));

const NUM = ['r', 'fov', 'ox', 'oy', 'escuro', 'azul', 'pontos', 'onda', 'tam', 'sol', 'perto', 'marca', 's0', 's1', 's2', 's3', 's4',
  'ax', 'ay', 'aesc', 'arx', 'ary', 'arz', 'avis', 'varre', 'mont', 'mT', 'fog', 'traca', 'tracos', 'grade', 'guias', 'fundo', 'grama', 'altura', 'chega', 'cabe', 'chave', 'trilha', 'tf', 'aurora', 'cadente', 'rastro', 'cz', 'cvis', 'sombra', 'sf', 'nuvem', 'nfim', 'cidade', 'nev', 'rede', 'abert', 'vira', 'olha'];
const nova = () => ({ ...Object.fromEntries(NUM.map((k) => [k, 0])), r: 3, fov: 38, tam: 1, sol: 1, onda: 1, s0: 1, s1: 1, s2: 1, s3: 1, s4: 1, chave: 1, cz: 0.2, d: V().set(0, 0, 1), f: V().set(0, 0, -1), u: V().set(0, 1, 0) });
const zerar = (o) => { for (const k of NUM) o[k] = 0; o.r = 3; o.fov = 38; o.tam = o.sol = o.onda = o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = o.chave = 1; o.cz = 0.2; return o; };

export class Palco {
  constructor(caixa, opcoes) {
    const leve = this.leve = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;
    this.caixa = caixa;
    this.globo = new Globo(caixa, { ...opcoes, leve });
    const { cena, cam, render } = this.globo;
    Object.assign(this, { cena, cam, render });
    this.t = 0;
    this.abertura = 0;          // 0 → 1 na entrada: o Sol nasce
    this.giro = 0; this.giroV = 0; // a pessoa gira a Estação com o dedo
    this.mx = 0; this.my = 0; this.alvoX = 0; this.alvoY = 0;
    this.sol = criarSol(); this.cena.add(this.sol.grupo);
    this.cupula = criarCupula(); this.cam.add(this.cupula);
    this.sombra = criarSombra(); this.cena.add(this.sombra.grupo);
    this.nuvens = criarNuvens(); this.cena.add(this.nuvens.malha);
    this.trilha = criarTrilha(); this.aurora = criarAurora(); this.cadentes = criarCadentes(); this.poeira = criarPoeira(leve);
    this.cena.add(this.trilha.grupo, this.aurora.grupo, this.cadentes.grupo); this.cam.add(this.poeira.malha);
    this.nevoa = criarNevoa(leve); this.ligacoes = criarLigacoes(); this.letreiro = criarLetreiro(leve);
    this.cena.add(this.nevoa.malha, this.letreiro.malha); this.globo.eci.add(this.ligacoes.malha); this.nuvens.uni.uFlu.value = this.nevoa.tex;
    this.acab = leve ? null : criarAcabamento(render, this.nevoa.tex, this.nevoa.px);
    this.dedo = { x: 0.5, y: 0.5, vx: 0, vy: 0, dx: 0, dy: 0, forca: 0, visto: false }; // cursor ou dedo, 0..1, y para cima
    this.volta = 0; this.voltaV = 0; this.olho = { x: 0, y: 0, ax: 0, ay: 0 }; this.fSombra = null; this.onda = { x: 0.5, y: 0.5, r: 9, f: 0 }; this.alvoRede = V().set(0, 0, 1);
    this.vel = 0; this.escalaAtual = 0;
    this.chave = new THREE.DirectionalLight('#dfe6ff', 0); this.chave.position.set(-1.2, 1.4, 1.6); this.cam.add(this.chave, this.chave.target); this.chave.target.position.set(0, 0, -1);
    render.shadowMap.enabled = !leve; render.shadowMap.autoUpdate = false; // sombra dos painéis sobre os módulos: só quando a Estação aparece
    if (!leve) { this.chave.castShadow = true; this.chave.shadow.mapSize.set(2048, 2048); this.chave.shadow.bias = -0.0006; this.chave.shadow.radius = 2.2; }
    this.suporte = new THREE.Group(); this.cam.add(this.suporte);
    this.perto = criarEstacaoDePerto(render, leve).then((p) => { this.nave = p; this.suporte.add(p.raiz); if (p.esquema) this.cena.add(...p.esquema.telas); opcoes.aoCarregar?.(); });

    this.A = nova(); this.B = nova(); this.P = nova();
    this.v = Array.from({ length: 12 }, V);
    this.q = new THREE.Quaternion(); this.m4 = new THREE.Matrix4();
    this.T = V().set(0, 0, 1); this.Q = V();
    if (!leve) addEventListener('pointermove', (e) => { this.alvoX = (e.clientX / innerWidth) * 2 - 1; this.alvoY = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

    const mexeu = (e) => {
      const d = this.dedo, x = e.clientX / innerWidth, y = 1 - e.clientY / innerHeight;
      if (d.visto && performance.now() - d.quando < 160) { d.dx += x - d.x; d.dy += y - d.y; }
      d.x = x; d.y = y; d.visto = true; d.quando = performance.now(); d.toque = e.pointerType === 'touch';
    };
    addEventListener('pointermove', mexeu, { passive: true }); addEventListener('pointerdown', mexeu, { passive: true });

    // nitidez: começa no máximo razoável e cai sozinha se os quadros atrasarem
    this.niveis = [2, 1.5, 1.25, 1, 0.8, 0.65].filter((n) => n <= Math.max(1, Math.min(devicePixelRatio, leve ? 1.5 : 2)));
    if (this.niveis[0] < Math.min(devicePixelRatio, leve ? 1.5 : 2)) this.niveis.unshift(Math.min(devicePixelRatio, leve ? 1.5 : 2));
    this.nivel = 0; this.lentos = 0; this.medidos = 0;
    this.medir();
    new ResizeObserver(() => this.medir()).observe(caixa);
  }

  medir() {
    const w = this.caixa.clientWidth, h = this.caixa.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h; this.asp = w / h;
    this.render.setPixelRatio(this.niveis[this.nivel]);
    this.render.setSize(w, h);
    this.globo.medir(w, h);
    this.acab?.medir(this.render.domElement.width, this.render.domElement.height);
    this.globo.uPt.uPx.value = this.niveis[this.nivel];
    this.globo.uPt.uAlt.value = h;
  }

  /** Mantém 60 quadros por segundo baixando a nitidez. Se baixar não ajudar, o limite é da tela ou da bateria: volta atrás. */
  vigiar(ms) {
    if (ms > 120 || document.hidden || this.desistiu) return;
    this.media = (this.media ?? 16) * 0.94 + ms * 0.06;
    if (++this.medidos < 70) return;
    if (this.antesMedia) {
      const ajudou = this.media < this.antesMedia * 0.88;
      this.antesMedia = 0;
      if (!ajudou) { if (this.guardado) { this.acab = this.guardado; this.guardado = null; } else this.nivel--; this.medir(); this.desistiu = true; setTimeout(() => { this.desistiu = false; this.medidos = 0; }, 45_000); return; }
    }
    if (this.media > 19.5 && this.acab && (this.nivel === this.niveis.length - 1 || this.niveis[this.nivel + 1] < 1)) { this.antesMedia = this.media; this.guardado = this.acab; this.acab = null; this.medidos = 0; return; } // antes de borrar a imagem, abre mão do acabamento
    this.guardado = null;
    if (this.media > 19.5 && this.nivel < this.niveis.length - 1) { this.antesMedia = this.media; this.nivel++; this.medir(); this.medidos = 0; }
  }

  /** Passa uma vez por todas as cenas atrás da tela de entrada, para nenhuma engasgar na estreia. */
  async aquecer() {
    await Promise.all([this.perto, this.globo.modelo, ...this.globo.texturas]).catch(() => {});
    await document.fonts?.load('760 260px "Anybody Variable"', 'Órbita').catch(() => {}); // o letreiro lê o desenho das letras
    const r = this.render;
    this.aquecendo = true;
    r.setPixelRatio(1); r.setSize(96, 96, false); this.acab?.medir(96, 96);
    for (const [id, p] of [['inicio', 0], ['enxame', 0.3], ['enxame', 0.95], ['janela', 0.3], ['trilha', 0.6], ['raiox', 0.12], ['raiox', 0.25], ['raiox', 0.34], ['raiox', 0.6], ['raiox', 0.97], ['sombra', 0.5], ['mergulho', 0.7], ['noites', 0], ['aovivo', 0], ['fim', 0.5]]) {
      if (id === 'fim' && this.letreiro.ativo) this.letra = { perto: true, p: 0, caixa: { x: 0, y: 0, l: Math.min(this.asp * 1.72, 3.5) } };
      this.quadro(0.0001, { de: id, para: null, k: 0, pDe: p, pPara: 0 });
      await new Promise((ok) => setTimeout(ok));
    }
    r.compile(this.cena, this.cam); // rede, letreiro e confetes, que ainda não apareceram
    this.aquecendo = false; this.letra = null;
    this.medir();
  }

  bases() {
    const S = this.globo.sol, C = this.globo.foco, [T, Q] = [this.T, this.Q];
    // T: o ponto da linha entre dia e noite mais perto da cidade
    T.copy(C).addScaledVector(S, -C.dot(S));
    if (T.lengthSq() < 0.02) T.set(0, 1, 0).addScaledVector(S, -S.y);
    T.normalize();
    Q.crossVectors(S, T).normalize();
  }

  /** Câmera rente à Terra: ang = graus para dentro da noite, giro = graus para o lado do Sol, inclina = graus acima do horizonte. */
  rasante(o, ang, r, giro, inclina) {
    const S = this.globo.sol, a = ang * RAD, f = this.v[0];
    o.d.copy(this.T).multiplyScalar(Math.cos(a)).addScaledVector(S, -Math.sin(a)).normalize();
    f.copy(S).addScaledVector(o.d, -S.dot(o.d)).normalize().applyAxisAngle(o.d, giro * RAD);
    o.f.copy(f).multiplyScalar(Math.cos(inclina * RAD)).addScaledVector(o.d, Math.sin(inclina * RAD)).normalize();
    o.u.copy(o.d); o.r = r;
  }

  /** Câmera olhando para o centro da Terra. */
  frontal(o, dir, r) { o.d.copy(dir).normalize(); o.r = r; o.f.copy(o.d).negate(); o.u.set(0, 1, 0); }

  tomada(id, p, o) {
    zerar(o);
    const t = this.t, retrato = this.asp < 0.9;
    switch (id) {
      case 'inicio': {
        const ab = 1 - (1 - this.abertura) ** 3;
        this.rasante(o, 43 - ab * 9.5 - p * 5, 1.2 + p * 0.25, retrato ? -4 : 11, (retrato ? -31 : -30.5) + p * 9);
        o.fov = 40; o.perto = 1; o.s4 = o.s3 = o.s2 = o.s1 = 0.0; o.s0 = 0;
        o.avis = 1; o.aesc = (retrato ? 0.92 : 0.6) * (0.9 + ab * 0.1) + p * p * 1.6;
        o.ax = (retrato ? 0.06 : 0.45) + (1 - ab) * 0.5 - p * 0.2; o.ay = (retrato ? 0.56 : 0.36) + (1 - ab) * 0.16 + p * p * 1.9;
        o.arx = 0.42 - p * 0.7; o.ary = 0.92 + Math.sin(t * 0.09) * 0.16 + (1 - ab) * 0.7 + p * 0.5; o.arz = -0.2 + Math.sin(t * 0.13) * 0.03;
        o.chave = 1.9; o.cadente = 1; o.aurora = 1; o.nev = 0.85;
        break;
      }
      case 'enxame': {
        const longe = janela(0.44, 0.56, 0.7, 0.8, p), chega = rampa(0.74, 1, p);
        const dir = this.v[1].copy(this.globo.foco).applyAxisAngle(this.v[2].set(0, 1, 0), (-24 + p * 60) * RAD + this.volta * (1 - chega));
        dir.y += 0.12;
        if (this.globo.dirIss) dir.normalize().lerp(this.v[3].copy(this.globo.dirIss).addScaledVector(this.globo.velIss, -0.35), chega);
        this.frontal(o, dir, (retrato ? 5.6 : 4.5) + longe * (retrato ? 15 : 11.5) - chega * (retrato ? 2.6 : 2.1));
        o.escuro = 0.972 - chega * 0.6; o.azul = 0.5 - chega * 0.35; o.pontos = 1 - chega; o.sol = 0.25;
        o.onda = rampa(0, 0.22, p) * 0.999 + (p > 0.24 ? 0.001 : 0);
        const net = janela(0.2, 0.25, 0.44, 0.49, p), geo = janela(0.48, 0.54, 0.7, 0.75, p), resto = Math.max(net, geo, chega);
        o.s4 = lerp(1, 0.05, Math.max(geo, chega)); o.s3 = lerp(1, 0.06, Math.max(net, chega)); o.s2 = lerp(1, 0.06, resto); o.s1 = lerp(1, 0.06, resto); o.s0 = 1;
        o.tam = 1.35 + geo * 1.6 + net * 0.35; o.marca = chega;
        o.rastro = 1 - chega * 0.6 + geo * 0.8 - net * 0.62; o.nev = 0.4; o.rede = rampa(0.12, 0.24, p) * (1 - geo) * (1 - chega * 0.7); o.abert = 0.62;
        o.ox = retrato ? 0 : 0.15 * rampa(0.19, 0.27, p); o.oy = retrato ? 0.16 * rampa(0.19, 0.27, p) : 0;
        break;
      }
      case 'janela': {
        // a volta passa perto do polo que está na noite, para as auroras ficarem embaixo da janela
        const S = this.globo.sol, T = this.v[2].set(0, S.y < 0 ? 1 : -1, 0); T.addScaledVector(S, -S.dot(T)).normalize();
        T.multiplyScalar(0.86).addScaledVector(this.v[3].crossVectors(S, T), 0.5).normalize();
        const a = lerp(100, -62, p), an = a * RAD, f = this.v[0];
        o.d.copy(T).multiplyScalar(Math.cos(an)).addScaledVector(S, -Math.sin(an)).normalize();
        f.copy(S).multiplyScalar(Math.cos(an)).addScaledVector(T, Math.sin(an));
        o.f.copy(f).multiplyScalar(Math.cos(47 * RAD)).addScaledVector(o.d, -Math.sin(47 * RAD)).normalize();
        o.u.copy(o.d); o.r = 1.24; o.olha = 1;
        const passa = rampa(0.84, 1, p);
        o.fov = 58; o.perto = 1; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.aurora = 1.5;
        o.cvis = 1; o.cz = lerp(3.1, 2.15, rampa(0, 0.84, p)) - passa * 2.12; o.chave = 0.8;
        break;
      }
      case 'trilha': { // a Terra gira por baixo enquanto a linha se desenha
        const gira = this.v[1].copy(this.globo.foco).setY(0).normalize().applyAxisAngle(EIXO, (150 - rampa(0, 0.78, p) * 150) * RAD + this.volta * (1 - rampa(0.74, 1, p)));
        gira.y = 0.28; const perto = rampa(0.74, 1, p);
        gira.normalize().lerp(this.v[3].copy(this.globo.foco), perto * 0.7);
        this.frontal(o, gira, (retrato ? 5.4 : 3.75) - perto * (retrato ? 1.4 : 0.85));
        o.ox = retrato ? 0 : 0.17; o.oy = retrato ? 0.17 : 0;
        o.escuro = 0.62; o.azul = 0.35; o.pontos = 0.35; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.sol = 0;
        o.nev = 0.35; o.trilha = 1; o.tf = 0.004 + rampa(0.02, 0.78, p) * 0.996; o.cidade = 1;
        break;
      }
      case 'raiox': {
        this.rasante(o, 74, 1.55, 24, retrato ? -30 : -33);
        o.fov = 36; o.escuro = 0.25; o.azul = 0.5; o.perto = 0.6; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.sol = 0; o.chave = 3.4; o.cadente = 1;
        // 1) desce até quase tocar o campo  2) vira desenho  3) o foguete traz a primeira peça e as outras chegam, na ordem real  4) volta a ser sólida
        const campo = 1 - rampa(0.185, 0.225, p), desce = rampa(0.045, 0.15, p), reto = (a, b) => clamp((p - a) / (b - a), 0, 1);
        o.avis = 1; o.cabe = 1; o.aesc = 1;
        o.grama = rampa(-0.02, 0.06, p) * campo; o.altura = lerp(54, 15, desce) + (1 - campo) * 60;
        o.varre = janela(0.21, 0.285, 0.895, 0.945, p); o.fundo = janela(0.215, 0.275, 0.9, 0.955, p); o.guias = reto(0.245, 0.4); o.traca = reto(0.272, 0.4); o.tracos = janela(0.26, 0.28, 0.86, 0.9, p);
        o.fog = reto(0.285, 0.4); o.grade = rampa(0.35, 0.44, p) * (1 - rampa(0.88, 0.94, p)); o.mT = reto(0.4, 0.87) * 36.2; o.mont = janela(0.285, 0.34, 0.88, 0.94, p); o.chega = reto(0.93, 0.998);
        o.arx = lerp(lerp(0.42, 0.74, desce), 0.56, 1 - campo); o.arz = 0;
        o.ary = 0.72 + rampa(0, 0.17, p) * 0.36 + rampa(0.2, 0.3, p) * 0.12 + reto(0.3, 0.88) * 1.15 + rampa(0.9, 1, p) * 0.55;
        break;
      }
      case 'sombra': {
        const dir = this.Q; // de lado: o Sol entra pela direita
        o.d.copy(dir); o.u.copy(this.T); o.r = (retrato ? 6.4 : 4.7) - rampa(0.2, 0.9, p) * 0.5;
        const mira = this.v[4].copy(this.T).multiplyScalar(retrato ? -0.2 : 0.42);
        o.f.copy(mira).addScaledVector(dir, -o.r).normalize();
        o.ox = retrato ? 0 : 0.17; o.oy = retrato ? 0.16 : 0;
        o.escuro = 0.12; o.sombra = 1; o.nev = 0.3; o.sf = this.fSombra ?? p; o.sol = 0; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.azul = 0.12;
        break;
      }
      case 'mergulho': case 'ceu': { // a descida só termina quando o céu da pessoa já está chegando
        const q = id === 'ceu' ? 1 : p * 0.5;
        this.frontal(o, this.v[1].copy(this.globo.foco).addScaledVector(this.T, 0.02), 1.09 + 2.1 * (1 - rampa(0, 1, q)) ** 2);
        o.u.copy(this.v[5].set(0, 1, 0).applyAxisAngle(o.d, q * 0.5));
        o.escuro = 0.1; o.perto = 1; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.sol = 0; o.nuvem = rampa(0.12, 1, q); o.nfim = id === 'ceu' ? 1 : 0;
        break;
      }
      case 'noites': {
        this.rasante(o, 62, 1.7, 40, -36); o.fov = 42; o.perto = 0.7; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0.5; o.sol = 0.6; o.cadente = 1; o.aurora = 1; o.nev = 0.7;
        break;
      }
      case 'aovivo': {
        const c = this.globo.livre.position;
        this.frontal(o, this.v[1].copy(c), c.length() * (retrato ? 1.75 : 1));
        o.ox = retrato ? 0 : 0.14; o.oy = retrato ? 0.015 : 0; o.marca = 1; o.fov = 38; o.sol = 0.8;
        o.rastro = 0.14; o.aurora = 1; o.nev = 0.12; o.rede = 0.9; o.abert = 0.4; const l = this.globo.ligados; TIPOS.forEach((k, i) => { o[`s${i}`] = l[k]; });
        break;
      }
      case 'fim': {
        this.rasante(o, 47 - rampa(0, 1, p) * 15, 1.16, 0, (retrato ? -27 : -30) + p * 1.5);
        o.fov = 40; o.perto = 1; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.cadente = 1; o.aurora = 1; o.nev = 0.8;
        break;
      }
    }
    return o;
  }

  misturar(a, b, k, o) {
    for (const n of NUM) o[n] = a[n] + (b[n] - a[n]) * k;
    o.r = Math.exp(lerp(Math.log(a.r), Math.log(b.r), k));
    // direções giram em arco, sem atravessar a Terra
    const arco = (x, y, z) => { this.q.setFromUnitVectors(x, y); z.copy(x).applyQuaternion(this.q.slerp(IDENT, 1 - k)); };
    arco(a.d, b.d, o.d); arco(a.f, b.f, o.f);
    o.u.copy(a.u).lerp(b.u, k); if (o.u.lengthSq() < 1e-4) o.u.copy(b.u); o.u.normalize();
    return o;
  }

  /**
   * Acha tamanho e posição para a Estação (aberta ou não, com ou sem campo) caber inteira no espaço livre da tela:
   * abaixo do menu, acima da régua e ao lado do texto.
   */
  enquadrar(P, mw, mh, d, dt, saida) {
    const ret = this.asp < 0.9, x0 = ret ? -0.95 : -1 + 2 * Math.min(0.47, (this.w * 0.045 + 600) / this.w), x1 = ret ? 0.95 : 0.955, y1 = 1 - (2 * (ret ? 76 : 96)) / this.h, y0 = ret ? -0.02 : -1 + (2 * 92) / this.h;
    const e = this.eu ??= new THREE.Euler(), q = this.qf ??= new THREE.Quaternion(), v = this.v[11];
    q.setFromEuler(e.set(P.arx, P.ary + this.giro, P.arz));
    let s = this.sFit || 0.0006, px = 0, py = 0;
    const g = Math.min(1, P.grama * 2), pts = this.nave.pontosDaCaixa(P.mont, P.mT, P.fog, 0, 0);
    // o que está sendo mostrado fica sempre à mesma distância da câmera, mesmo longe do centro da Estação
    let z0 = 1e9, z1 = -1e9; for (let k = 0; k < pts.length; k += 3) { const z = v.set(pts[k], pts[k + 1], pts[k + 2]).applyQuaternion(q).z; if (z < z0) z0 = z; if (z > z1) z1 = z; } const cz = ((z0 + z1) / 2) * P.mont;
    for (let volta = 0; volta < 7; volta++) {
      let a = 9, b = -9, c = 9, h = -9;
      const ver = (x, y, z) => { v.set(x, y, z).applyQuaternion(q).multiplyScalar(s); const w = d - v.z + cz * s, X = (v.x + px) / (w * mw), Y = (v.y + py) / (w * mh); if (X < a) a = X; if (X > b) b = X; if (Y < c) c = Y; if (Y > h) h = Y; };
      for (let k = 0; k < pts.length; k += 3) ver(pts[k], pts[k + 1], pts[k + 2]);
      if (g > 0.01) for (const i of [-1, 1]) for (const j of [-1, 1]) ver(i * 38 * g, -P.altura * g, j * 57 * g);
      if (P.chega > 0.6) ver(27, 0, 0);
      const k = Math.min((x1 - x0) / (b - a), (y1 - y0) / (h - c));
      s *= k; px = (px + ((x0 + x1) / 2 - (a + b) / 2) * mw * d) ; py = (py + ((y0 + y1) / 2 - (c + h) / 2) * mh * d);
    }
    // girar com o dedo não faz a Estação "respirar": o tamanho acompanha com calma
    this.sFit = this.sFit ? this.sFit + (s - this.sFit) * (1 - Math.exp(-dt * 7)) : s;
    if (s < this.sFit) this.sFit = s;
    saida.s = this.sFit; saida.z = -cz * this.sFit; saida.x = px; saida.y = py; return saida;
  }

  /** Um quadro. `onde` = { de, para, k, pDe, pPara } vem do roteiro. */
  quadro(dt, onde) {
    this.t += dt;
    const g = this.globo;
    g.mover(dt, this.t);
    this.bases(); this.sentir(dt);
    this.mx += (this.alvoX - this.mx) * (1 - Math.exp(-dt * 4)); this.my += (this.alvoY - this.my) * (1 - Math.exp(-dt * 4));
    let P = this.tomada(onde.de, onde.pDe, this.A);
    if (onde.k > 0 && onde.para) P = this.misturar(this.A, this.tomada(onde.para, onde.pPara, this.B), onde.k, this.P);

    // câmera
    const { cam } = this, livre = onde.de === 'aovivo' && onde.k < 0.02, m = livre ? 0 : 1;
    cam.position.copy(P.d).multiplyScalar(P.r);
    const dir = this.v[6].crossVectors(P.f, P.u).normalize(), cima = this.v[7].crossVectors(dir, P.f).normalize();
    const f = this.v[8].copy(P.f).addScaledVector(dir, this.mx * 0.022 * m).addScaledVector(cima, -this.my * 0.018 * m).normalize();
    if (P.olha > 0.01) { const k = P.olha; f.applyAxisAngle(cima, -this.olho.x * 0.5 * k).applyAxisAngle(dir, this.olho.y * 0.36 * k); }
    this.m4.lookAt(this.v[9].set(0, 0, 0), f, cima); cam.quaternion.setFromRotationMatrix(this.m4);
    const largo = Math.min(1.75, Math.max(1, 0.86 / this.asp)), fov = 2 * Math.atan(Math.tan((P.fov * RAD) / 2) * (this.asp < 0.86 ? 1 + (largo - 1) * 0.35 : 1));
    cam.fov = fov / RAD; cam.aspect = this.asp;
    cam.setViewOffset(this.w, this.h, -P.ox * this.w, P.oy * this.h, this.w, this.h);
    cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();

    // luzes e Terra
    g.uTerra.uEscuro.value = P.escuro; g.uTerra.uPerto.value = P.perto; g.uAr.uAzul.value = P.azul;
    g.uPt.uPontos.value = P.pontos; g.pontos.visible = P.pontos > 0.01;
    g.uni.uOnda.value = P.onda; g.uni.uTam.value = P.tam;
    const lig = g.uni.uLiga.value; for (let i = 0; i < 5; i++) lig[i] = P[`s${i}`];
    this.chave.intensity = P.chave * (P.avis > 0 || P.cvis > 0 ? 1 : 0);
    g.vivo = livre; g.ctrl.enabled = livre;
    g.marcar(P.marca, onde.de === 'aovivo' && onde.k < 0.5, P.cidade > 0.5);

    // Estação de perto, presa à câmera
    const mh = Math.tan(fov / 2), mw = mh * this.asp;
    if (this.nave) {
      const v = P.avis > 0.01 && P.aesc > 0.01;
      this.suporte.visible = v;
      if (v) {
        const d = 0.09; let s = (P.aesc * Math.min(mw, mh * 1.35) * d) / 54.8 * Math.min(1, P.avis * 1.2), x = (P.ax + P.ox * 2) * mw * d, y = P.ay * mh * d, fz = 0;
        this.giro += this.giroV * dt; this.giroV *= Math.exp(-dt * 2.4);
        if (P.cabe > 0.001) { const f = this.enquadrar(P, mw, mh, d, dt, this.saida ??= {}), k = P.cabe; s = lerp(s, f.s * Math.min(1, P.avis * 1.2), k); x = lerp(x, f.x, k); y = lerp(y, f.y, k); fz = f.z * k; } else this.sFit = 0;
        this.suporte.position.set(x + this.mx * 0.0012, y - this.my * 0.0008, fz - d);
        this.suporte.scale.setScalar(Math.max(s, 1e-7));
        this.suporte.rotation.set(P.arx, P.ary + this.giro * P.cabe, P.arz);
        this.altura = P.altura;
        if (!this.leve) { // a caixa da sombra acompanha o tamanho da Estação
          const c = this.chave, e = this.suporte.scale.x; c.target.position.copy(this.suporte.position); c.position.set(-1.2, 1.5, 2.1).normalize().multiplyScalar(e * 160).add(this.suporte.position);
          const q = c.shadow.camera; q.left = q.bottom = -e * 78; q.right = q.top = e * 78; q.near = e * 60; q.far = e * 260; q.updateProjectionMatrix(); c.shadow.normalBias = e * 0.12; this.render.shadowMap.needsUpdate = true;
        }
        // inspeção: a peça tocada sai do lugar e volta para a vitrine
        const quer = this.inspeciona != null && P.mont > 0.6 ? 1 : 0; if (quer) this.inspG = this.inspeciona; this.inspW = (this.inspW ?? 0) + (quer - (this.inspW ?? 0)) * (1 - Math.exp(-dt * 4)); if (this.inspW > 0.002) this.inspA = (this.inspA ?? -0.3) + dt * 0.32; else { this.inspW = 0; this.inspA = -0.3; }
        if (P.varre > 0) { // a linha do olhar, em metros no espaço da Estação: as peças fogem dela
          const r = this.nave.raiz; r.updateWorldMatrix(true, false); const im = this.m4.copy(r.matrixWorld).invert(), dir = this.v[8].set(this.lx, this.ly, 0.5).unproject(cam).sub(cam.position).normalize().transformDirection(im), or = this.v[9].copy(cam.position).applyMatrix4(im), l = this.nave.olhar;
          l.o[0] = or.x; l.o[1] = or.y; l.o[2] = or.z; l.d[0] = dir.x; l.d[1] = dir.y; l.d[2] = dir.z; const uy = this.asp < 0.9 ? 0.47 : 0.02, ux = this.asp < 0.9 ? 0 : (-1 + 2 * Math.min(0.47, (this.w * 0.045 + 600) / this.w) + 0.955) / 2, cv = this.v[10];
          cv.set(ux, uy, 0.5).unproject(cam).sub(cam.position).normalize().transformDirection(im).toArray(l.v ??= [0, 0, 0]); cv.setFromMatrixColumn(cam.matrixWorld, 1).transformDirection(im).toArray(l.cima ??= [0, 0, 0]); cv.setFromMatrixColumn(cam.matrixWorld, 0).transformDirection(im).toArray(l.lado ??= [0, 0, 0]);
          { const q = l.inspecao ??= {}; q.g = this.inspG ?? -1; q.w = this.inspW ?? 0; q.volta = (this.inspA ?? 0) * q.w; } l.tan = mh * (this.asp < 0.9 ? 0.52 : 0.84); l.larg = mw * (this.asp < 0.9 ? 0.92 : 0.955 - ux); l.perto = cam.near / this.suporte.scale.x; l.longe = d / this.suporte.scale.x;
          l.f = (this.dedo.toque ? this.dedo.forca : this.dedo.visto ? 0.35 + this.dedo.forca * 0.65 : 0) * (1 - (this.inspW ?? 0)) * (this.aquecendo ? 0 : 1);
        }
        this.nave.campo.malhaConf.material.uniforms.uEsc.value = (this.h * this.niveis[this.nivel] * s) / (2 * mh);
        this.nave.estado({ varredura: P.varre, T: P.mT, foguete: P.fog, tracado: P.traca, tracos: P.tracos, grade: P.grade, guias: P.guias, fundo: P.fundo, foco: -1, gramado: P.grama, altura: P.altura, chega: P.chega }, dt, this.t);
      }
    }
    if (this.nave?.esquema && this.suporte.visible && P.varre > 0) { this.nave.esquema.medir(this.render.domElement.width, this.render.domElement.height, this.niveis[this.nivel]); this.nave.esquema.U.uAsp.value = this.asp; this.nave.esquema.filmar(this.nave.raiz, cam, this.suporte.scale.x, 0.09); }
    const cu = this.cupula; cu.visible = P.cvis > 0.02;
    if (cu.visible) { // a cúpula chega de trás da câmera e, no fim, a câmera sai pela janela
      const e = 0.05 / Math.max(1, 0.95 / this.asp) * 1; cu.scale.setScalar(e);
      cu.position.set(this.mx * 0.0022 + this.olho.x * 0.026, -this.my * 0.0018 + this.olho.y * -0.019, -e * lerp(-0.4, P.cz, rampa(0, 1, P.cvis)));
      cu.rotation.set(this.my * 0.02, this.mx * 0.03, (this.t * 0.004) % 6.28);
    }
    const so = this.sombra;
    if (P.sombra > 0.01) { this.m4.makeBasis(g.sol, this.T, this.Q); so.grupo.quaternion.setFromRotationMatrix(this.m4); }
    this.brilhoVisto = so.atualizar(P.sombra, rampa(0.08, 0.92, P.sf), this.t);
    const nu = this.nuvens; nu.malha.visible = P.nuvem > 0.01;
    nu.uni.uP.value = P.nuvem; nu.uni.uFim.value = rampa(0.62, 0.97, P.nfim); nu.uni.uAsp.value = this.asp; nu.uni.uT.value = this.t;
    g.uni.uRastro.value = P.rastro * 95; g.rastros.visible = P.rastro > 0.05;
    this.trilha.atualizar(P.trilha, P.tf, this.t); this.aurora.atualizar(P.aurora, g.sol, this.t);
    this.cadentes.atualizar(P.cadente, this.asp, dt); this.poeira.atualizar(this.aquecendo ? 2 : this.vel * (1 - P.nfim), dt);
    const visSol = this.sol.atualizar(cam, g.sol, this.asp, P.sol, this.t);
    // a rede de satélites acende onde a pessoa aponta
    if (P.rede > 0.01) {
      const v = this.v[8].set(this.lx, this.ly, 0.5).unproject(cam).sub(cam.position).normalize(), o = cam.position, b = o.dot(v), q = b * b - (o.lengthSq() - 1.17);
      if (this.dedo.visto && q > 0) this.alvoRede.copy(o).addScaledVector(v, -b - Math.sqrt(q)).normalize().applyQuaternion(this.q.copy(g.eci.quaternion).invert());
      else if (!this.dedo.visto) this.alvoRede.copy(g.focoEci);
    }
    this.ligacoes.atualizar(g, P.rede * (this.asp < 0.9 ? 0.8 : 1), P.abert || 0.5, this.alvoRede, dt, this.t);
    this.soprar(dt, P, visSol);
    this.letreiro.atualizar({ ...this.letra, cursor: { x: this.lx * this.asp, y: this.ly, vx: this.dedo.vx * this.asp * 2, vy: this.dedo.vy * 2, forca: this.dedo.forca }, asp: this.asp, px: this.niveis[this.nivel], mapa: g.uTerra.rel.value.image, malhas: this.nave?.solidas, dt, t: this.t });
    const w = this.onda; w.r += dt * 1.15; w.f *= Math.exp(-dt * 2.6);
    if (this.acab) {
      const u = this.acab.u; u.forcaF.value = P.nev; u.aber.value = 0.003 + Math.min(1, Math.abs(this.vel) / 3) * 0.03; u.onda.value.set(w.x, w.y, w.r, w.f > 0.01 ? w.f : 0); u.brilho.value = 0.62 - P.varre * 0.26;
      this.acab.filmar(this.cena, cam, { sol: (this.vRaio ??= V()).set(this.sol.x * 0.5 + 0.5, this.sol.y * 0.5 + 0.5, Math.min(1, visSol) * 0.55), aspecto: this.asp, t: this.t });
    } else this.render.render(this.cena, cam);
  }

  /** Cursor, giros e olhares, todos com inércia. */
  sentir(dt) {
    const d = this.dedo, k = 1 - Math.exp(-dt * 14), i = Math.max(dt, 0.004);
    d.vx += (d.dx / i - d.vx) * k; d.vy += (d.dy / i - d.vy) * k; d.dx = d.dy = 0;
    d.forca += ((performance.now() - (d.quando ?? -9999) < 260 ? 1 : 0) - d.forca) * (1 - Math.exp(-dt * 5));
    const s = 1 - Math.exp(-dt * 9); this.lx = (this.lx ?? 0) + (d.x * 2 - 1 - (this.lx ?? 0)) * s; this.ly = (this.ly ?? 0) + (d.y * 2 - 1 - (this.ly ?? 0)) * s;
    this.volta += this.voltaV * dt; this.voltaV *= Math.exp(-dt * 2.2); if (!this.segura) this.volta *= Math.exp(-dt * 0.35);
    const o = this.olho; if (!this.segura) { o.ax *= Math.exp(-dt * 1.1); o.ay *= Math.exp(-dt * 1.1); } o.x += (o.ax - o.x) * (1 - Math.exp(-dt * 6)); o.y += (o.ay - o.y) * (1 - Math.exp(-dt * 6));
  }

  /** O que move a névoa neste quadro: cursor, vento do Sol e rolagem. */
  soprar(dt, P, sol) {
    const n = this.nevoa, d = this.dedo; if (!motor.pronto || this.aquecendo) return;
    const rap = Math.min(3, Math.hypot(d.vx * this.asp, d.vy));
    const teto = Math.min(1, 3.5 / (Math.hypot(d.vx, d.vy) + 1e-3)); // movimentos muito rápidos não rasgam a imagem
    if (rap > 0.02) { const f = 60 * dt, frio = 0.5 + 0.5 * Math.sin(this.t * 0.7); n.soprar(d.x, d.y, d.vx * teto * 1.5 * f, d.vy * teto * 1.1 * f, 0.055, rap * 0.05 * f * (1 - frio * 0.75), rap * 0.062 * f * (0.3 + frio * 0.7)); }
    if (sol > 0.05 && P.nev > 0.05) { const a = this.t * 1.9 + Math.sin(this.t * 3.1) * 2, f = 60 * dt * sol; n.soprar(this.sol.x * 0.5 + 0.5 + Math.cos(a) * 0.02, this.sol.y * 0.5 + 0.5 + Math.sin(a) * 0.03, Math.cos(a) * 0.32 * f, Math.sin(a) * 0.24 * f, 0.05, 0.016 * f, 0.003 * f); }
    if (Math.abs(this.vel) > 0.25) { const v = Math.max(-2.5, Math.min(2.5, this.vel)); n.soprar(Math.random(), Math.random(), 0, v * 0.5, 0.16, 0, Math.abs(v) * 0.006); }
    n.passo(dt, P.nev, !this.acab);
  }

  /** Toque: um anel de luz se abre e a névoa explode em volta. x, y de 0 a 1, y para cima. */
  tocar(x, y) {
    Object.assign(this.onda, { x, y, r: 0, f: 1 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; this.nevoa.soprar(x + (Math.cos(a) * 0.03) / this.asp, y + Math.sin(a) * 0.03, Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0.035, i % 2 ? 0.16 : 0.02, i % 2 ? 0.02 : 0.2); }
  }

  raio(cx, cy) { return this.v[8].set((cx / this.w) * 2 - 1, 1 - (cy / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(); }
  /** Que ponto do campo está sob (cx, cy)? Em metros, ou nulo. */
  noCampo(cx, cy) {
    if (!this.nave?.campo.grupo.visible) return null;
    const g = this.nave.campo.grupo; g.updateWorldMatrix(true, false);
    const m = this.m4.copy(g.matrixWorld).invert(), d = this.raio(cx, cy).transformDirection(m), o = this.v[9].copy(this.cam.position).applyMatrix4(m), k = -o.y / d.y;
    return k > 0 ? { x: o.x + d.x * k, z: o.z + d.z * k } : null;
  }
  /** Que peça já montada está sob (cx, cy)? Devolve o número do grupo, ou nulo. */
  naPeca(cx, cy) {
    if (!this.nave?.esquema) return null; const r = this.nave.raiz; r.updateWorldMatrix(true, false);
    const m = this.m4.copy(r.matrixWorld).invert(), d = this.raio(cx, cy).transformDirection(m), o = this.v[9].copy(this.cam.position).applyMatrix4(m); return this.nave.tocada([o.x, o.y, o.z], [d.x, d.y, d.z]);
  }
  /** Fração do trajeto (0..1) do esquema da sombra mais perto de (cx, cy), para pôr a Estação ali. */
  naOrbita(cx, cy) {
    const g = this.sombra.grupo; g.updateWorldMatrix(true, false);
    const m = this.m4.copy(g.matrixWorld).invert(), d = this.raio(cx, cy).transformDirection(m), o = this.v[9].copy(this.cam.position).applyMatrix4(m), k = -o.z / d.z, x = o.x + d.x * k, y = o.y + d.y * k;
    let a = Math.atan2(y, x); if (a < -1.2) a += 2 * Math.PI;
    const f = clamp((a - 0.35) / (Math.PI / 2 + 0.95), 0, 1);
    return 0.08 + 0.84 * (0.5 - Math.sin(Math.asin(1 - 2 * f) / 3)); // desfaz a suavização da rampa
  }

  /** Posição na tela de um ponto da Estação (em metros), já com a peça deslocada. */
  naTela(x, y, z, out) {
    this.nave.raiz.updateWorldMatrix(true, false);
    const v = this.v[10].set(x, y, z).applyMatrix4(this.nave.raiz.matrixWorld).project(this.cam);
    out.x = ((v.x + 1) / 2) * this.w; out.y = ((1 - v.y) / 2) * this.h; return out;
  }
}
const IDENT = new THREE.Quaternion(), EIXO = new THREE.Vector3(0, 1, 0);
