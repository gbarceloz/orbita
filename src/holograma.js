// A Estação de perto: sólida, em raio-x e desmontada, conforme a pessoa rola a página.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { carregarEstacao } from './globo.js';

const pausa = () => new Promise((r) => setTimeout(r));

/** Para onde vai cada peça quando a Estação se abre. c = centro da peça, em metros. */
const DESTINO = {
  ISS_modulos: (c) => [c.x * 0.2 + 3, -17 + c.y * 0.3, c.z * 0.3],
  ISS_paineis: (c) => [Math.sign(c.x) * 13, 5, c.z * 0.4],
  ISS_radiadores: (c) => [-15, 17, c.z * 0.32],
  ISS_trelica: (c) => [0, 0, c.z * 0.4],
};
const COR = { ISS_modulos: [1, 0.72, 0.5], ISS_paineis: [0.36, 0.5, 1], ISS_radiadores: [0.62, 0.86, 1], ISS_trelica: [0.8, 0.82, 1] };

/** Separa a malha em peças soltas e grava em cada vértice o deslocamento da sua peça. */
function separar(geo, destino) {
  const pos = geo.attributes.position, ind = geo.index.array, n = pos.count;
  const id = new Uint32Array(n), chaves = new Map();
  for (let i = 0; i < n; i++) {
    const k = (Math.round(pos.getX(i) * 100) + 8192) * 268435456 + (Math.round(pos.getY(i) * 100) + 8192) * 16384 + Math.round(pos.getZ(i) * 100) + 8192;
    let j = chaves.get(k);
    if (j === undefined) chaves.set(k, j = i);
    id[i] = j;
  }
  const pai = Uint32Array.from({ length: n }, (_, i) => i);
  const raiz = (a) => { while (pai[a] !== a) a = pai[a] = pai[pai[a]]; return a; };
  for (let i = 0; i < ind.length; i += 3) {
    const a = raiz(id[ind[i]]);
    pai[raiz(id[ind[i + 1]])] = a; pai[raiz(id[ind[i + 2]])] = a;
  }
  const soma = new Map();
  for (let i = 0; i < n; i++) {
    const r = raiz(id[i]);
    let s = soma.get(r);
    if (!s) soma.set(r, s = { x: 0, y: 0, z: 0, n: 0 });
    s.x += pos.getX(i); s.y += pos.getY(i); s.z += pos.getZ(i); s.n++;
  }
  for (const s of soma.values()) s.d = destino({ x: s.x / s.n, y: s.y / s.n, z: s.z / s.n });
  const desl = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) desl.set(soma.get(raiz(id[i])).d, i * 3);
  geo.setAttribute('desl', new THREE.BufferAttribute(desl, 3));

  // arestas vivas: onde duas faces se encontram em ângulo
  const visto = new Map(), linhas = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const por = (a, b) => { linhas.push(a, b); };
  for (let i = 0; i < ind.length; i += 3) {
    const t = [id[ind[i]], id[ind[i + 1]], id[ind[i + 2]]];
    A.fromBufferAttribute(pos, t[0]); B.fromBufferAttribute(pos, t[1]).sub(A); C.fromBufferAttribute(pos, t[2]).sub(A);
    const nor = B.cross(C).normalize().clone();
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3], k = a < b ? a * n + b : b * n + a, q = visto.get(k);
      if (q === undefined) visto.set(k, { nor, a, b });
      else if (q) { if (q.nor.dot(nor) < 0.86) por(a, b); visto.set(k, null); }
    }
  }
  for (const q of visto.values()) if (q) por(q.a, q.b);
  return { linhas, desl };
}

const COMUM = /* glsl */`
attribute vec3 desl; uniform float uExp;
vec3 abrir(vec3 p){ float k=clamp(uExp*1.45-abs(p.z)/55.*.45,0.,1.); return p+desl*(k*k*(3.-2.*k)); }`;

export async function criarEstacaoDePerto(render) {
  const uni = { uVar: { value: -80 }, uExp: { value: 0 }, uT: { value: 0 }, uForca: { value: 1 } };
  const raiz = new THREE.Group();
  const corpo = await carregarEstacao();
  const pm = new THREE.PMREMGenerator(render);
  const amb = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  const matHolo = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`${COMUM}
attribute vec3 cor; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vZ; varying vec3 vP0;
void main(){ vec4 mv=modelViewMatrix*vec4(abrir(position),1.); vN=normalMatrix*normal; vV=-mv.xyz; vC=cor; vZ=position.z; vP0=position; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`
uniform float uVar,uT,uForca; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vZ; varying vec3 vP0;
void main(){
  if(vZ>uVar) discard;
  float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.7);
  float linhas=.82+.18*sin(vP0.y*9.-uT*5.);
  float frente=exp(-(uVar-vZ)*.35);
  gl_FragColor=vec4(vC*(.035+f*.34)*linhas*uForca+vec3(1.,.78,.55)*frente*.8,1.);
}` });
  const matAresta = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`${COMUM}
attribute vec3 cor; varying vec3 vC; varying float vZ; varying float vF;
void main(){ vec4 mv=modelViewMatrix*vec4(abrir(position),1.); vC=cor; vZ=position.z; vF=position.x*.11+position.y*.07; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`
uniform float uVar,uT,uForca; varying vec3 vC; varying float vZ; varying float vF;
void main(){ if(vZ>uVar) discard; float onda=pow(.5+.5*sin(vZ*.09+vF-uT*1.7),14.); float frente=exp(-(uVar-vZ)*.3);
  gl_FragColor=vec4((vC*(.42+onda*.9)+vec3(1.,.7,.4)*frente*1.6)*uForca,1.); }` });

  const holo = new THREE.Group();
  for (const no of [...corpo.children]) {
    const cor = COR[no.name], destino = DESTINO[no.name];
    if (!destino) continue;
    const malhas = no.isMesh ? [no] : [...no.children];
    for (const m of malhas) {
      const g = m.geometry, { linhas, desl } = separar(g, destino), pos = g.attributes.position;
      const pinta = (k) => { const c = new Float32Array(k * 3); for (let i = 0; i < k; i++) c.set(cor, i * 3); return new THREE.BufferAttribute(c, 3); };
      g.setAttribute('cor', pinta(pos.count));
      const h = new THREE.Mesh(g, matHolo); h.frustumCulled = false;
      const p = new Float32Array(linhas.length * 3), d = new Float32Array(linhas.length * 3);
      linhas.forEach((v, i) => { p.set([pos.getX(v), pos.getY(v), pos.getZ(v)], i * 3); d.set([desl[v * 3], desl[v * 3 + 1], desl[v * 3 + 2]], i * 3); });
      const ga = new THREE.BufferGeometry();
      ga.setAttribute('position', new THREE.BufferAttribute(p, 3)); ga.setAttribute('desl', new THREE.BufferAttribute(d, 3)); ga.setAttribute('cor', pinta(linhas.length));
      const a = new THREE.LineSegments(ga, matAresta); a.frustumCulled = false;
      holo.add(h, a);

      const mat = m.material = m.material.clone();
      mat.envMap = amb; mat.envMapIntensity = 0.42;
      if (/celula/.test(mat.name)) { mat.envMapIntensity = 1.1; }
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uni);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMUM}\nvarying float vZ0;`)
          .replace('#include <begin_vertex>', 'vec3 transformed=abrir(position); vZ0=position.z;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uVar; varying float vZ0;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(vZ0<uVar) discard;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.62,.34)*exp(-(vZ0-uVar)*.7)*3.;');
      };
      m.frustumCulled = false;
      await pausa();
    }
  }
  raiz.add(corpo, holo);

  // campo de futebol (105 × 68 m) na mesma escala
  const v = [], y = -21, L = 52.5, W = 34;
  const faixa = (x1, z1, x2, z2, a, b) => v.push(x1 - a, y, z1 - b, x2 - a, y, z2 - b, x2 + a, y, z2 + b, x1 - a, y, z1 - b, x2 + a, y, z2 + b, x1 + a, y, z1 + b);
  const lin = (x1, z1, x2, z2, n = 14) => { const d = Math.hypot(x2 - x1, z2 - z1), a = (-(z2 - z1) / d) * 0.24, b = ((x2 - x1) / d) * 0.24; for (let i = 0; i < n; i++) faixa(x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n, x1 + ((x2 - x1) * (i + 1)) / n, z1 + ((z2 - z1) * (i + 1)) / n, a, b); };
  const ret = (z1, z2, w) => { lin(-w, z1, w, z1); lin(w, z1, w, z2); lin(w, z2, -w, z2); lin(-w, z2, -w, z1); };
  const arco = (cx, cz, r, a0, a1) => { const n = 40; for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n; lin(cx + r * Math.cos(a), cz + r * Math.sin(a), cx + r * Math.cos(b), cz + r * Math.sin(b), 1); } };
  ret(-L, L, W); lin(-W, 0, W, 0); arco(0, 0, 9.15, 0, Math.PI * 2);
  for (const s of [-1, 1]) { ret(s * L, s * (L - 16.5), 20.16); ret(s * L, s * (L - 5.5), 9.16); arco(0, s * (L - 11), 9.15, s > 0 ? Math.PI + 0.64 : 0.64, s > 0 ? 2 * Math.PI - 0.64 : Math.PI - 0.64); }
  const gc = new THREE.BufferGeometry(); gc.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const uCampo = { uForca: { value: 0 } };
  const campo = new THREE.Mesh(gc, new THREE.ShaderMaterial({
    uniforms: uCampo, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vD; void main(){ vD=length(position.xz)/62.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uForca; varying float vD; void main(){ float k=smoothstep(0.,.12,uForca*1.15-vD); float f=exp(-pow(uForca*1.15-vD,2.)*120.); gl_FragColor=vec4(vec3(.55,1.,.74)*k*.8+vec3(1.)*f*k,1.); }',
  }));
  campo.frustumCulled = false;
  raiz.add(campo);

  return {
    raiz, corpo, holo, campo, uni,
    /** varredura 0 = sólida, 1 = raio-x; aberta 0..1; gramado 0..1 */
    estado(varredura, aberta, gramado, t) {
      uni.uVar.value = varredura <= 0 ? -200 : varredura >= 1 ? 200 : -62 + varredura * 124;
      uni.uExp.value = aberta; uni.uT.value = t;
      corpo.visible = varredura < 1; holo.visible = varredura > 0;
      uCampo.uForca.value = gramado; campo.visible = gramado > 0.01;
    },
  };
}
