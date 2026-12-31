// Globo 3D no referencial da Terra: ela fica parada e o céu gira em volta.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { sgp4, gstime, jday, sunPos } from 'satellite.js';
import { criarSatrec, raioDeVisao, RAIO_TERRA } from './passagens.js';

const R = RAIO_TERRA;
const MU = 398600.4418 / R ** 3; // raios da Terra³/s²
const MAX = 16000;
export const TIPOS = ['estacao', 'ciencia', 'terra', 'geo', 'internet'];
export const CORES = { estacao: '#fff4df', ciencia: '#ff9fb4', terra: '#7fe0cf', geo: '#ffcf70', internet: '#9db1ff' };

/** km no referencial inercial → unidades da cena (raios da Terra, Y para o norte) */
const paraCena = (p, v = new THREE.Vector3()) => v.set(p.x / R, p.z / R, -p.y / R);
export const deLatLon = (lat, lon, r = 1) => {
  const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(a) * Math.cos(o), r * Math.sin(a), -r * Math.cos(a) * Math.sin(o));
};
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let modelo; // o GLB do Blender é baixado uma vez e usado no globo e na seção da Estação
export function carregarEstacao() {
  modelo ??= new GLTFLoader().loadAsync('./models/estacao.glb').then((g) => g.scene.getObjectByName('HERO_iss'));
  return modelo.then((m) => m.clone(true));
}

const terraVert = /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const terraFrag = /* glsl */`
uniform sampler2D dia, noite, rel; uniform vec3 sol; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  float s=dot(N,sol);
  vec3 r=texture2D(rel,vUv).rgb;
  float nuvem=smoothstep(.22,1.,r.b);
  float mar=(1.-smoothstep(.0,.35,r.g))*(1.-nuvem);
  vec3 chao=texture2D(dia,vUv).rgb;
  chao=mix(chao,vec3(1.),nuvem*.92);
  float luz=smoothstep(-.08,.9,s);
  vec3 cor=chao*(luz*1.75)*mix(vec3(1.,.72,.5),vec3(1.),smoothstep(.0,.35,s));
  vec3 H=normalize(sol+V);
  cor+=vec3(1.,.86,.7)*mar*pow(max(dot(N,H),0.),70.)*.55*step(0.,s);
  float n=1.-smoothstep(-.16,.06,s);
  cor+=(chao*vec3(.055,.075,.17)+vec3(.004,.007,.024))*n;                                   // luar fraco para ler os continentes
  cor+=pow(texture2D(noite,vUv).rgb,vec3(1.25))*vec3(1.5,1.12,.78)*n*(1.-nuvem*.65)*1.5;
  float borda=pow(1.-max(dot(N,V),0.),3.2);
  vec3 ar=mix(vec3(.16,.2,.52),mix(vec3(1.,.58,.36),vec3(.42,.62,1.),smoothstep(-.05,.35,s)),smoothstep(-.3,.05,s));
  cor=mix(cor,ar,borda*mix(.35,.8,smoothstep(-.25,.2,s)));
  gl_FragColor=vec4(cor,1.);
  #include <colorspace_fragment>
}`;
const arFrag = /* glsl */`
uniform vec3 sol; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 V=normalize(cameraPosition-vP); vec3 N=normalize(vN);
  float f=max(dot(-N,V),0.);
  float a=pow(smoothstep(0.,.62,f),2.6);
  float s=dot(normalize(vP),sol);
  vec3 c=mix(vec3(.18,.22,.6),mix(vec3(1.,.55,.36),vec3(.4,.6,1.),smoothstep(.0,.45,s)),smoothstep(-.35,.1,s));
  gl_FragColor=vec4(c,a*mix(.22,.85,smoothstep(-.35,.35,s)));
  #include <colorspace_fragment>
}`;
const satVert = /* glsl */`
attribute vec3 vel; attribute float t0; attribute float tipo;
uniform float uT, uPx; uniform vec3 uSol; uniform float uLiga[5]; uniform vec3 uCor[5];
varying vec4 vC;
void main(){
  float dt=uT-t0; vec3 p=position; float r=length(p);
  vec3 a=-${MU.toExponential(6)}*p/(r*r*r);
  p+=vel*dt+.5*a*dt*dt;
  int k=int(tipo+.5); float on=0.; vec3 c=vec3(1.);
  for(int i=0;i<5;i++) if(i==k){ on=uLiga[i]; c=uCor[i]; }
  float d=dot(p,uSol); float lado=length(p-d*uSol);
  float luz=(d<0.&&lado<1.)?.3:1.;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  float base=k==4?1.35:2.9;
  gl_PointSize=clamp(base*uPx*3.4/-mv.z,1.*uPx,base*1.7*uPx);
  vC=vec4(c,luz*(k==4?.62:.95));
  if(on<.5||r<.5) gl_Position=vec4(2.,2.,2.,1.);
}`;
const satFrag = /* glsl */`
varying vec4 vC;
void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vC.rgb,vC.a*smoothstep(.5,.3,d));
#include <colorspace_fragment>
}`;

export class Globo {
  constructor(caixa, { relogio, aoEscolher }) {
    Object.assign(this, { caixa, relogio, aoEscolher });
    this.sats = [];
    this.fila = [];
    this.ligados = { estacao: 1, ciencia: 1, terra: 1, geo: 1, internet: 1 };
    this.seguir = false;
    this.cursor = 0;
    this.base = Date.now();

    const r = this.render = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    caixa.prepend(r.domElement);
    this.cena = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.05, 60);
    this.cam.position.copy(deLatLon(-10, -45, 3.6));
    const c = this.ctrl = new OrbitControls(this.cam, r.domElement);
    Object.assign(c, { enablePan: false, enableZoom: true, enableDamping: true, dampingFactor: 0.07, rotateSpeed: 0.45, minDistance: 1.5, maxDistance: 14 });
    // a roda do mouse rola a página; o zoom fica nos botões e na pinça
    r.domElement.addEventListener('wheel', (e) => e.stopImmediatePropagation(), { capture: true });
    r.domElement.style.touchAction = 'pan-y';
    c.addEventListener('start', () => { this.voo = null; });

    this.sol = new THREE.Vector3(1, 0, 0);
    this.luz = new THREE.DirectionalLight('#fff0dc', 3.4);
    this.cena.add(this.luz, new THREE.HemisphereLight('#8fa2ff', '#3a2a40', 1.1));
    this.eci = new THREE.Group();
    this.cena.add(this.eci);
    this.montarTerra();
    this.montarSatelites();
    this.montarMarcas();

    this.obsTam = new ResizeObserver(() => this.medir());
    this.obsTam.observe(caixa);
    this.medir();
    new IntersectionObserver(([e]) => { this.naTela = e.isIntersecting; if (e.isIntersecting) this.pedir(); }).observe(caixa);
    this.ouvirPonteiro();
  }

  montarTerra() {
    const man = new THREE.LoadingManager(() => this.caixa.classList.add('pronto'));
    const ler = (f, srgb) => {
      const t = new THREE.TextureLoader(man).load(`./textures/${f}`);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;
      return t;
    };
    const sol = { value: this.sol };
    const geo = new THREE.SphereGeometry(1, 128, 64);
    this.cena.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: terraVert, fragmentShader: terraFrag,
      uniforms: { dia: { value: ler('dia.jpg', true) }, noite: { value: ler('noite.jpg', true) }, rel: { value: ler('relevo-oceano-nuvens.jpg') }, sol },
    })));
    const ar = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: terraVert, fragmentShader: arFrag, uniforms: { sol },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ar.scale.setScalar(1.14);
    this.cena.add(ar);

    const n = 1400, p = new Float32Array(n * 3), k = new Float32Array(n * 3);
    let semente = 7;
    const acaso = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const z = acaso() * 2 - 1, a = acaso() * 6.2832, q = Math.sqrt(1 - z * z), b = 0.25 + acaso() ** 4 * 0.75;
      p.set([30 * q * Math.cos(a), 30 * z, 30 * q * Math.sin(a)], i * 3);
      k.set([b, b * 0.95, b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(k, 3));
    this.eci.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false })));
  }

  montarSatelites() {
    const g = this.geo = new THREE.BufferGeometry();
    const at = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a.array; };
    this.p = at('position', 3); this.v = at('vel', 3); this.t0 = at('t0', 1); this.tipo = at('tipo', 1);
    g.setDrawRange(0, 0);
    this.uni = {
      uT: { value: 0 }, uPx: { value: this.render.getPixelRatio() }, uSol: { value: new THREE.Vector3() },
      uLiga: { value: [1, 1, 1, 1, 1] }, uCor: { value: TIPOS.map((t) => new THREE.Color(CORES[t])) },
    };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: satVert, fragmentShader: satFrag, uniforms: this.uni, transparent: true, depthWrite: false }));
    m.frustumCulled = false;
    this.eci.add(m);
  }

  fio(cor, largura, opacidade = 1, tracos) {
    const m = new LineMaterial({ color: cor, linewidth: largura, transparent: true, opacity: opacidade, depthWrite: false, ...(tracos && { dashed: true, dashSize: tracos, gapSize: tracos }) });
    const l = new Line2(new LineGeometry(), m);
    l.frustumCulled = false; l.visible = false;
    return l;
  }

  montarMarcas() {
    this.orbita = this.fio('#ffb98a', 2, 0.9);
    this.orbitaSel = this.fio('#ffffff', 1.4, 0.75);
    this.eci.add(this.orbita, this.orbitaSel);
    this.circulo = this.fio('#ffb98a', 1.6, 0.95, 0.018);
    this.cena.add(this.circulo);
    this.pino = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffb98a' }));
    this.pino.visible = false;
    this.cena.add(this.pino);
    this.estacao = new THREE.Group();
    this.estacao.visible = false;
    this.cena.add(this.estacao);
    carregarEstacao().then((m) => { m.scale.setScalar(1 / 109); this.estacao.add(m); this.pedir(); }).catch(() => {});
    const rotulo = (cls) => { const e = document.createElement('span'); e.className = `rotulo ${cls}`; e.hidden = true; this.caixa.append(e); return e; };
    this.rotIss = rotulo('iss'); this.rotIss.textContent = 'Estação Espacial';
    this.rotCidade = rotulo('cidade');
    this.dica = rotulo('dica');
  }

  // ---------- dados
  definirIss(tle) {
    this.iss = criarSatrec(tle);
    this.orbitaDe = 0;
  }

  adicionar(itens, tipo) {
    const k = TIPOS.indexOf(tipo);
    for (const s of itens) this.fila.push({ ...s, tipo: k });
    this.pedir();
  }

  processarFila() {
    const t = this.relogio.agora();
    const fim = performance.now() + 5;
    while (this.fila.length && this.sats.length < MAX && performance.now() < fim) {
      const s = this.fila.shift();
      s.rec = criarSatrec(s);
      const i = this.sats.push(s) - 1;
      this.tipo[i] = s.tipo;
      this.propagar(i, t);
    }
    this.geo.setDrawRange(0, this.sats.length);
    this.geo.attributes.tipo.needsUpdate = true;
  }

  estadoEci(rec, ms) {
    const r = sgp4(rec, (jday(new Date(ms)) - rec.jdsatepoch - (rec.jdsatepochF ?? 0)) * 1440);
    return r?.position && Number.isFinite(r.position.x) ? r : null;
  }

  propagar(i, ms) {
    const r = this.estadoEci(this.sats[i].rec, ms), j = i * 3;
    this.t0[i] = (ms - this.base) / 1000;
    if (!r) { this.p.fill(0, j, j + 3); this.v.fill(0, j, j + 3); return; }
    this.p[j] = r.position.x / R; this.p[j + 1] = r.position.z / R; this.p[j + 2] = -r.position.y / R;
    this.v[j] = r.velocity.x / R; this.v[j + 1] = r.velocity.z / R; this.v[j + 2] = -r.velocity.y / R;
  }

  recalcular(ms) {
    const n = this.sats.length;
    if (n) {
      const salto = Math.abs(ms - (this.ultimo ?? ms)) > 120_000;
      const lote = salto ? n : Math.min(n, Math.ceil(n / (Math.abs(this.relogio.vel) > 100 ? 20 : 90)));
      for (let q = 0; q < lote; q++) { this.propagar(this.cursor, ms); this.cursor = (this.cursor + 1) % n; }
      for (const a of ['position', 'vel', 't0']) this.geo.attributes[a].needsUpdate = true;
    }
    this.ultimo = ms;
  }

  tracarOrbita(linha, rec, ms) {
    const periodo = (2 * Math.PI) / rec.no; // minutos
    const pts = [], v = new THREE.Vector3();
    for (let i = 0; i <= 180; i++) {
      const e = this.estadoEci(rec, ms + (i / 180 - 0.5) * periodo * 60_000);
      if (e) { paraCena(e.position, v); pts.push(v.x, v.y, v.z); }
    }
    if (pts.length < 6) return;
    linha.geometry.dispose();
    linha.geometry = new LineGeometry();
    linha.geometry.setPositions(pts);
    linha.visible = true;
  }

  // ---------- comandos
  ligar(tipo, sim) { this.ligados[tipo] = sim ? 1 : 0; this.uni.uLiga.value = TIPOS.map((t) => this.ligados[t]); if (!sim) this.escolher(null); this.pedir(); }

  definirCidade(c) {
    this.cidade = c;
    this.pino.position.copy(deLatLon(c.lat, c.lon, 1.004));
    this.pino.visible = true;
    this.rotCidade.textContent = c.nome;
    const ang = raioDeVisao(420), n = this.pino.position.clone().normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(n);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const w = n.clone().cross(u), pts = [];
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * 2 * Math.PI;
      const q = n.clone().multiplyScalar(Math.cos(ang)).addScaledVector(u, Math.sin(ang) * Math.cos(a)).addScaledVector(w, Math.sin(ang) * Math.sin(a)).multiplyScalar(1.004);
      pts.push(q.x, q.y, q.z);
    }
    this.circulo.geometry.dispose();
    this.circulo.geometry = new LineGeometry();
    this.circulo.geometry.setPositions(pts);
    this.circulo.computeLineDistances();
    this.circulo.visible = true;
    this.pedir();
  }

  voarPara(dir, dist) {
    this.seguir = false;
    const de = this.cam.position.clone();
    const alvo = dir.clone().normalize();
    if (semMovimento()) { this.cam.position.copy(alvo.multiplyScalar(dist)); this.pedir(); return; }
    this.voo = { de: de.clone().normalize(), dDe: de.length(), giro: new THREE.Quaternion().setFromUnitVectors(de.clone().normalize(), alvo), dPara: dist, t: 0 };
    this.pedir();
  }

  voarParaCidade(dist = 3.1) { if (this.cidade) this.voarPara(deLatLon(this.cidade.lat, this.cidade.lon), dist); }

  voarParaEstacao() {
    if (!this.dirIss) return;
    // um pouco de lado, para ver o volume dela contra a borda da Terra
    const lado = this.dirIss.clone().cross(this.velIss).normalize();
    this.voarPara(this.dirIss.clone().addScaledVector(lado, 0.42).addScaledVector(this.velIss, 0.25), 2.5);
    this.seguir = true;
  }

  zoom(f) {
    const d = THREE.MathUtils.clamp(this.cam.position.length() * f, this.ctrl.minDistance, this.ctrl.maxDistance);
    this.voo = { de: this.cam.position.clone().normalize(), dDe: this.cam.position.length(), giro: new THREE.Quaternion(), dPara: d, t: semMovimento() ? 1 : 0.35 };
    this.pedir();
  }

  // ---------- escolher satélite
  posicaoNaTela(p, v) {
    v.copy(p).project(this.cam);
    return { x: ((v.x + 1) / 2) * this.larg, y: ((1 - v.y) / 2) * this.alt, z: v.z };
  }

  escondido(p) { // a Terra está na frente?
    const o = this.cam.position, d = p.clone().sub(o), L = d.length();
    d.divideScalar(L);
    const b = o.dot(d), q = b * b - (o.lengthSq() - 1);
    return q > 0 && -b - Math.sqrt(q) < L - 0.002 && -b - Math.sqrt(q) > 0;
  }

  achar(x, y, raio) {
    const t = (this.relogio.agora() - this.base) / 1000, v = new THREE.Vector3(), q = new THREE.Vector3();
    let melhor = null, d2 = raio * raio;
    for (let i = 0; i < this.sats.length; i++) {
      if (!this.ligados[TIPOS[this.tipo[i]]]) continue;
      const j = i * 3, dt = t - this.t0[i];
      if (!this.p[j] && !this.p[j + 1]) continue;
      v.set(this.p[j] + this.v[j] * dt, this.p[j + 1] + this.v[j + 1] * dt, this.p[j + 2] + this.v[j + 2] * dt).applyQuaternion(this.eci.quaternion);
      const s = this.posicaoNaTela(v, q);
      const e = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (e < d2 && s.z < 1 && !this.escondido(v)) { d2 = e; melhor = i; }
    }
    return melhor;
  }

  ouvirPonteiro() {
    const el = this.render.domElement;
    let ini = null, ultimo = 0;
    const pos = (e) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    el.addEventListener('pointerdown', (e) => { ini = pos(e); });
    el.addEventListener('pointerup', (e) => {
      const [x, y] = pos(e);
      if (ini && Math.hypot(x - ini[0], y - ini[1]) < 6) this.escolher(this.achar(x, y, e.pointerType === 'touch' ? 26 : 12));
      ini = null;
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.buttons || performance.now() - ultimo < 60) return;
      ultimo = performance.now();
      const i = this.achar(...pos(e), 10);
      el.style.cursor = i === null ? 'grab' : 'pointer';
      if (this.sel == null) this.mostrarDica(i);
    });
    el.addEventListener('pointerleave', () => { if (this.sel == null) this.mostrarDica(null); });
  }

  mostrarDica(i) { this.naDica = i; this.dica.hidden = i === null; if (i !== null) this.dica.textContent = this.sats[i].nome; }

  escolher(i) {
    this.sel = i;
    this.mostrarDica(i);
    this.orbitaSel.visible = false;
    if (i !== null) this.tracarOrbita(this.orbitaSel, this.sats[i].rec, this.relogio.agora());
    this.aoEscolher?.(i === null ? null : this.sats[i]);
    this.pedir();
  }

  // ---------- laço
  medir() {
    const { clientWidth: w, clientHeight: h } = this.caixa;
    if (!w || !h) return;
    Object.assign(this, { larg: w, alt: h });
    this.render.setSize(w, h);
    this.cam.aspect = w / h;
    // na tela larga o texto fica à esquerda, então o globo vai para a direita
    const larga = w > 900;
    this.cam.fov = larga ? 38 : 44;
    this.cam.setViewOffset(w, h, larga ? -w * 0.18 : 0, larga ? -h * 0.015 : 0, w, h);
    this.cam.updateProjectionMatrix();
    this.pedir();
  }

  pedir() { if (!this.quadro && this.naTela !== false) { this.quadro = requestAnimationFrame((t) => this.laco(t)); } }

  rotular(el, p, dx = 0, dy = 0) {
    const s = this.posicaoNaTela(p, new THREE.Vector3());
    const fora = s.z > 1 || this.escondido(p) || s.x < 0 || s.x > this.larg || s.y < 0 || s.y > this.alt;
    el.hidden = fora;
    if (!fora && dx > 0 && s.x + dx + el.offsetWidth > this.larg - 6) dx = -dx - el.offsetWidth; // não corta na borda
    if (!fora) el.style.transform = `translate(${Math.round(s.x + dx)}px, ${Math.round(s.y + dy)}px)`;
  }

  laco(agora) {
    this.quadro = 0;
    const dt = Math.min(0.05, (agora - (this.antes ?? agora)) / 1000);
    this.antes = agora;
    const ms = this.relogio.agora(), d = new Date(ms), g = gstime(d);
    if (this.fila.length) this.processarFila();
    this.recalcular(ms);
    this.eci.rotation.y = -g;
    this.eci.updateMatrixWorld();
    const s = paraCena(sunPos(jday(d)).rsun).normalize();
    this.uni.uSol.value.copy(s);
    this.sol.copy(s).applyQuaternion(this.eci.quaternion);
    this.luz.position.copy(this.sol).multiplyScalar(10);
    this.uni.uT.value = (ms - this.base) / 1000;

    if (this.iss) {
      const e = this.estadoEci(this.iss, ms);
      if (e) {
        const p = paraCena(e.position).applyQuaternion(this.eci.quaternion);
        const v = paraCena(e.velocity).applyQuaternion(this.eci.quaternion).normalize();
        const cima = p.clone().normalize();
        if (this.seguir && !this.voo && this.dirIss) this.cam.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(this.dirIss, cima));
        this.dirIss = cima; this.velIss = v;
        const x = v.clone().addScaledVector(cima, -v.dot(cima)).normalize();
        this.estacao.matrixAutoUpdate = false;
        const dist = this.cam.position.distanceTo(p);
        const esc = THREE.MathUtils.clamp(dist * 0.1, 0.09, 0.4);
        this.estacao.matrix.makeBasis(x, cima, x.clone().cross(cima)).scale(new THREE.Vector3(esc, esc, esc)).setPosition(p);
        this.estacao.visible = true;
        this.pIss = p;
        if (Math.abs(ms - this.orbitaDe) > 600_000) { this.tracarOrbita(this.orbita, this.iss, ms); this.orbitaDe = ms; }
      }
    }
    if (this.voo) {
      const f = this.voo;
      f.t = Math.min(1, f.t + dt / 1.5);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      const arco = Math.sin(Math.PI * k) * 0.35 * f.giro.angleTo(new THREE.Quaternion());
      this.cam.position.copy(f.de).applyQuaternion(new THREE.Quaternion().slerp(f.giro, k)).multiplyScalar(f.dDe + (f.dPara - f.dDe) * k + arco);
      if (f.t >= 1) this.voo = null;
    }
    this.ctrl.update();
    this.cam.updateMatrixWorld();
    if (this.pIss) this.rotular(this.rotIss, this.pIss, 0, 26);
    if (this.cidade) this.rotular(this.rotCidade, this.pino.position, 12, -10);
    if (this.naDica != null) {
      const j = this.naDica * 3, q = this.uni.uT.value - this.t0[this.naDica];
      this.rotular(this.dica, new THREE.Vector3(this.p[j] + this.v[j] * q, this.p[j + 1] + this.v[j + 1] * q, this.p[j + 2] + this.v[j + 2] * q).applyQuaternion(this.eci.quaternion), 12, -10);
    }
    this.render.render(this.cena, this.cam);
    this.pedir();
  }
}
