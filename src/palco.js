// O palco: uma cena só, filmada por uma câmera que o scroll dirige.
// Cada capítulo da página devolve uma "tomada"; entre dois capítulos as tomadas se misturam.
import * as THREE from 'three';
import { Globo, TIPOS } from './globo.js';
import { criarEstacaoDePerto } from './holograma.js';
import { criarSol, criarCupula, criarSombra, criarNuvens } from './cenario.js';

const RAD = Math.PI / 180;
const { clamp, lerp } = THREE.MathUtils;
const V = () => new THREE.Vector3();
const rampa = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const janela = (a, b, c, d, x) => rampa(a, b, x) * (1 - rampa(c, d, x));

const NUM = ['r', 'fov', 'ox', 'oy', 'escuro', 'azul', 'pontos', 'onda', 'tam', 'sol', 'perto', 'marca', 's0', 's1', 's2', 's3', 's4',
  'ax', 'ay', 'aesc', 'arx', 'ary', 'arz', 'avis', 'varre', 'abre', 'grama', 'chave', 'cz', 'cvis', 'sombra', 'sf', 'nuvem', 'nfim'];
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
    this.chave = new THREE.DirectionalLight('#dfe6ff', 0); this.chave.position.set(-1.2, 1.4, 1.6); this.cam.add(this.chave, this.chave.target); this.chave.target.position.set(0, 0, -1);
    this.suporte = new THREE.Group(); this.cam.add(this.suporte);
    this.perto = criarEstacaoDePerto(render).then((p) => { this.nave = p; this.suporte.add(p.raiz); opcoes.aoCarregar?.(); });

    this.A = nova(); this.B = nova(); this.P = nova();
    this.v = Array.from({ length: 12 }, V);
    this.q = new THREE.Quaternion(); this.m4 = new THREE.Matrix4();
    this.T = V().set(0, 0, 1); this.Q = V();
    if (!leve) addEventListener('pointermove', (e) => { this.alvoX = (e.clientX / innerWidth) * 2 - 1; this.alvoY = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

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
      if (!ajudou) { this.nivel--; this.medir(); this.desistiu = true; setTimeout(() => { this.desistiu = false; this.medidos = 0; }, 45_000); return; }
    }
    if (this.media > 19.5 && this.nivel < this.niveis.length - 1) { this.antesMedia = this.media; this.nivel++; this.medir(); this.medidos = 0; }
  }

  /** Passa uma vez por todas as cenas atrás da tela de entrada, para nenhuma engasgar na estreia. */
  async aquecer() {
    await Promise.all([this.perto, this.globo.modelo, ...this.globo.texturas]).catch(() => {});
    const r = this.render;
    this.aquecendo = true;
    r.setPixelRatio(1); r.setSize(96, 96, false);
    for (const [id, p] of [['inicio', 0], ['enxame', 0.3], ['enxame', 0.95], ['janela', 0.3], ['raiox', 0.2], ['raiox', 0.42], ['raiox', 0.7], ['sombra', 0.5], ['mergulho', 0.7], ['noites', 0], ['aovivo', 0], ['fim', 0.5]]) {
      this.quadro(0.0001, { de: id, para: null, k: 0, pDe: p, pPara: 0 });
      await new Promise((ok) => setTimeout(ok));
    }
    this.aquecendo = false;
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
        o.chave = 1.5;
        break;
      }
      case 'enxame': {
        const longe = janela(0.44, 0.56, 0.7, 0.8, p), chega = rampa(0.74, 1, p);
        const dir = this.v[1].copy(this.globo.foco).applyAxisAngle(this.v[2].set(0, 1, 0), (-24 + p * 60) * RAD);
        dir.y += 0.12;
        if (this.globo.dirIss) dir.normalize().lerp(this.v[3].copy(this.globo.dirIss).addScaledVector(this.globo.velIss, -0.35), chega);
        this.frontal(o, dir, (retrato ? 5.6 : 4.5) + longe * (retrato ? 15 : 11.5) - chega * (retrato ? 2.6 : 2.1));
        o.escuro = 0.972 - chega * 0.6; o.azul = 0.5 - chega * 0.35; o.pontos = 1 - chega; o.sol = 0.25;
        o.onda = rampa(0, 0.22, p) * 0.999 + (p > 0.24 ? 0.001 : 0);
        const net = janela(0.2, 0.25, 0.44, 0.49, p), geo = janela(0.48, 0.54, 0.7, 0.75, p), resto = Math.max(net, geo, chega);
        o.s4 = lerp(1, 0.05, Math.max(geo, chega)); o.s3 = lerp(1, 0.06, Math.max(net, chega)); o.s2 = lerp(1, 0.06, resto); o.s1 = lerp(1, 0.06, resto); o.s0 = 1;
        o.tam = 1.35 + geo * 1.6 + net * 0.35; o.marca = chega;
        o.ox = retrato ? 0 : 0.15 * rampa(0.19, 0.27, p); o.oy = retrato ? 0.16 * rampa(0.19, 0.27, p) : 0;
        break;
      }
      case 'janela': {
        const a = lerp(108, -62, p); // atravessa a noite, o amanhecer e o dia
        this.rasante(o, a, 1.24, 0, -47);
        // depois do meio-dia o "para a frente" continua sendo o sentido da órbita, não o Sol
        const S = this.globo.sol, an = a * RAD, f = this.v[0].copy(S).multiplyScalar(Math.cos(an)).addScaledVector(this.T, Math.sin(an));
        o.f.copy(f).multiplyScalar(Math.cos(47 * RAD)).addScaledVector(o.d, -Math.sin(47 * RAD)).normalize();
        const passa = rampa(0.84, 1, p);
        o.fov = 58; o.perto = 1; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0;
        o.cvis = 1; o.cz = lerp(3.1, 2.15, rampa(0, 0.84, p)) - passa * 2.12; o.chave = 0.8;
        break;
      }
      case 'raiox': {
        this.rasante(o, 74, 1.55, 24, retrato ? -30 : -33);
        o.fov = 36; o.escuro = 0.25; o.azul = 0.5; o.perto = 0.6; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.sol = 0;
        const topo = janela(0.0, 0.1, 0.27, 0.38, p);
        const abre = janela(0.5, 0.64, 0.8, 0.92, p);
        o.avis = 1; o.aesc = (retrato ? 0.88 : 0.67) - abre * (retrato ? 0.16 : 0.13) + topo * (retrato ? 0 : 0.04);
        o.ax = retrato ? 0 : 0.42; o.ay = (retrato ? 0.36 : 0.1) - abre * 0.04;
        o.arx = lerp(0.46, 1.18, topo); o.ary = lerp(0.95 + p * 0.3 + rampa(0.34, 0.6, p) * 0.36 + rampa(0.84, 1, p) * 0.7, 1.28 + p * 0.5, topo); o.arz = 0;
        o.grama = janela(0.06, 0.2, 0.28, 0.36, p); o.varre = janela(0.34, 0.5, 0.88, 0.99, p); o.abre = abre;
        o.chave = 3.4;
        break;
      }
      case 'sombra': {
        const dir = this.Q; // de lado: o Sol entra pela direita
        o.d.copy(dir); o.u.copy(this.T); o.r = (retrato ? 6.4 : 4.7) - rampa(0.2, 0.9, p) * 0.5;
        const mira = this.v[4].copy(this.T).multiplyScalar(retrato ? -0.2 : 0.42);
        o.f.copy(mira).addScaledVector(dir, -o.r).normalize();
        o.ox = retrato ? 0 : 0.17; o.oy = retrato ? 0.16 : 0;
        o.escuro = 0.12; o.sombra = 1; o.sf = p; o.sol = 0; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0; o.azul = 0.12;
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
        this.rasante(o, 62, 1.7, 40, -36); o.fov = 42; o.perto = 0.7; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0.5; o.sol = 0.6;
        break;
      }
      case 'aovivo': {
        const c = this.globo.livre.position;
        this.frontal(o, this.v[1].copy(c), c.length() * (retrato ? 1.75 : 1));
        o.ox = retrato ? 0 : 0.14; o.oy = retrato ? 0.015 : 0; o.marca = 1; o.fov = 38; o.sol = 0.8;
        const l = this.globo.ligados; TIPOS.forEach((k, i) => { o[`s${i}`] = l[k]; });
        break;
      }
      case 'fim': {
        this.rasante(o, 47 - rampa(0, 1, p) * 15, 1.16, 0, (retrato ? -27 : -30) + p * 1.5);
        o.fov = 40; o.perto = 1; o.s0 = o.s1 = o.s2 = o.s3 = o.s4 = 0;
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

  /** Um quadro. `onde` = { de, para, k, pDe, pPara } vem do roteiro. */
  quadro(dt, onde) {
    this.t += dt;
    const g = this.globo;
    g.mover(dt, this.t);
    this.bases();
    this.mx += (this.alvoX - this.mx) * (1 - Math.exp(-dt * 4)); this.my += (this.alvoY - this.my) * (1 - Math.exp(-dt * 4));
    let P = this.tomada(onde.de, onde.pDe, this.A);
    if (onde.k > 0 && onde.para) P = this.misturar(this.A, this.tomada(onde.para, onde.pPara, this.B), onde.k, this.P);

    // câmera
    const { cam } = this, livre = onde.de === 'aovivo' && onde.k < 0.02, m = livre ? 0 : 1;
    cam.position.copy(P.d).multiplyScalar(P.r);
    const dir = this.v[6].crossVectors(P.f, P.u).normalize(), cima = this.v[7].crossVectors(dir, P.f).normalize();
    const f = this.v[8].copy(P.f).addScaledVector(dir, this.mx * 0.022 * m).addScaledVector(cima, -this.my * 0.018 * m).normalize();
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
    g.marcar(P.marca, onde.de === 'aovivo' && onde.k < 0.5);

    // Estação de perto, presa à câmera
    const mh = Math.tan(fov / 2), mw = mh * this.asp;
    if (this.nave) {
      const v = P.avis > 0.01 && P.aesc > 0.01;
      this.suporte.visible = v;
      if (v) {
        const d = 0.09, s = (P.aesc * Math.min(mw, mh * 1.35) * d) / 54.8;
        this.giro += this.giroV * dt; this.giroV *= Math.exp(-dt * 2.4);
        this.suporte.position.set((P.ax + P.ox * 2) * mw * d + this.mx * 0.0012, P.ay * mh * d - this.my * 0.0008, -d);
        this.suporte.scale.setScalar(s * Math.min(1, P.avis * 1.2));
        this.suporte.rotation.set(P.arx, P.ary + this.giro * (P.chave > 2 ? 1 : 0), P.arz);
        this.nave.estado(P.varre, P.abre, P.grama, this.t);
      }
    }
    const cu = this.cupula; cu.visible = P.cvis > 0.02;
    if (cu.visible) { // a cúpula chega de trás da câmera e, no fim, a câmera sai pela janela
      const e = 0.05 / Math.max(1, 0.95 / this.asp) * 1; cu.scale.setScalar(e);
      cu.position.set(this.mx * 0.0022, -this.my * 0.0018, -e * lerp(-0.4, P.cz, rampa(0, 1, P.cvis)));
      cu.rotation.set(this.my * 0.02, this.mx * 0.03, (this.t * 0.004) % 6.28);
    }
    const so = this.sombra;
    if (P.sombra > 0.01) { this.m4.makeBasis(g.sol, this.T, this.Q); so.grupo.quaternion.setFromRotationMatrix(this.m4); }
    this.brilhoVisto = so.atualizar(P.sombra, rampa(0.08, 0.92, P.sf), this.t);
    const nu = this.nuvens; nu.malha.visible = P.nuvem > 0.01;
    nu.uni.uP.value = P.nuvem; nu.uni.uFim.value = rampa(0.62, 0.97, P.nfim); nu.uni.uAsp.value = this.asp; nu.uni.uT.value = this.t;
    this.sol.atualizar(cam, g.sol, this.asp, P.sol, this.t);
    this.render.render(this.cena, cam);
  }

  /** Posição na tela de um ponto da Estação (em metros), já com a peça deslocada. */
  naTela(x, y, z, out) {
    this.nave.raiz.updateWorldMatrix(true, false);
    const v = this.v[10].set(x, y, z).applyMatrix4(this.nave.raiz.matrixWorld).project(this.cam);
    out.x = ((v.x + 1) / 2) * this.w; out.y = ((1 - v.y) / 2) * this.h; return out;
  }
}
const IDENT = new THREE.Quaternion();
