// A Estação de perto: sólida, em raio-x e desmontada, conforme a pessoa rola a página.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { carregarEstacao } from './globo.js';
import { criarCampo } from './campo.js';

const pausa = () => new Promise((r) => setTimeout(r));

/** Para onde vai cada peça quando a Estação se abre. c = centro da peça, em metros. */
const DESTINO = {
  ISS_modulos: (c) => [c.x * 0.2 + 3, -17 + c.y * 0.3, c.z * 0.3],
  ISS_paineis: (c) => [Math.sign(c.x) * 13, 5, c.z * 0.4],
  ISS_radiadores: (c) => [-15, 17, c.z * 0.32],
  ISS_trelica: (c) => [0, 0, c.z * 0.4],
};
/** A que bloco cada peça pertence: asas, trechos da viga e módulos voam inteiros. */
const passo = (v, n) => Math.round(v / n) * n;
const BLOCO = {
  ISS_modulos: (c) => ({ x: passo(c.x, 9), y: passo(c.y, 9), z: passo(c.z, 9) }),
  ISS_paineis: (c) => ({ x: Math.sign(c.x) * 18, y: 5, z: Math.sign(c.z) * (Math.abs(c.z) > 42 ? 49 : 34) }),
  ISS_radiadores: (c) => ({ x: c.x < -7 ? -16 : -4, y: 2, z: passo(c.z, 14) }),
  ISS_trelica: (c) => ({ x: 0, y: 4.5, z: passo(c.z, 11) }),
};
const COR = { ISS_modulos: [1, 0.72, 0.5], ISS_paineis: [0.36, 0.5, 1], ISS_radiadores: [0.62, 0.86, 1], ISS_trelica: [0.8, 0.82, 1] };

/** Separa a malha em peças soltas e grava em cada vértice o deslocamento da sua peça. */
function separar(geo, destino, bloco) {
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
  for (const s of soma.values()) { const b = bloco({ x: s.x / s.n, y: s.y / s.n, z: s.z / s.n }); s.c = [b.x, b.y, b.z]; s.d = destino(b); }
  const desl = new Float32Array(n * 3), eixo = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = soma.get(raiz(id[i])); desl.set(s.d, i * 3); eixo.set(s.c, i * 3); }
  geo.setAttribute('eixo', new THREE.BufferAttribute(eixo, 3));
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
  return { linhas, desl, eixo };
}

const COMUM = /* glsl */`
attribute vec3 desl; attribute vec3 eixo; uniform float uExp; uniform vec4 uDedo; varying float vVoo;
vec3 abrir(vec3 p){ // cada peça sai na sua hora, dando uma volta em torno de si no caminho
  float hora=fract(dot(desl,vec3(.137,.371,.113))+dot(eixo,vec3(.021,.053,.017)));
  float k=clamp(uExp*1.7-hora*.7,0.,1.); k=k*k*(3.-2.*k); vVoo=4.*k*(1.-k);
  float a=vVoo*(hora-.5)*2.2, c=cos(a), s=sin(a); vec3 q=p-eixo; q=vec3(q.x*c-q.y*s,q.x*s+q.y*c,q.z);
  vec3 r=eixo+q+desl*k+vec3(0.,1.,0.)*vVoo*(hora-.5)*9.;
#ifndef SOMBRA
  // as peças soltas fogem do cursor: cada bloco se afasta inteiro da linha do olhar
  vec4 mc=modelViewMatrix*vec4(eixo+desl*k,1.); vec2 na=mc.xy/-mc.z-uDedo.xy; float d=length(na), f=exp(-d*d*uDedo.w)*uDedo.z*k;
  vec3 foge=(vec4(normalize(na+1e-5),.35,0.)*modelViewMatrix).xyz; r+=normalize(foge)*f*15.; vVoo+=f*.22;
#endif
  return r; }`;

export async function criarEstacaoDePerto(render, leve) {
  const uni = { uVar: { value: -80 }, uExp: { value: 0 }, uT: { value: 0 }, uForca: { value: 1 }, uDedo: { value: new THREE.Vector4(0, 0, 0, 200) } };
  const raiz = new THREE.Group();
  const [corpo, luz] = await Promise.all([carregarEstacao(), fetch('./models/estacao-luz.bin').then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]);
  let lido = 0; // luz ambiente por vértice, medida em C++ (cpp/ferramentas/oclusao.cpp)
  const sombra = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  sombra.defines = { SOMBRA: 1 };
  sombra.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMUM}\nvarying float vZ0;`).replace('#include <begin_vertex>', 'vec3 transformed=abrir(position); vZ0=position.z;'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uVar; varying float vZ0;\nvoid main() { if(vZ0<uVar) discard;'); };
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
uniform float uVar,uT,uForca; varying vec3 vC; varying float vZ; varying float vF; varying float vVoo;
void main(){ if(vZ>uVar) discard; float onda=pow(.5+.5*sin(vZ*.09+vF-uT*1.7),14.); float frente=exp(-(uVar-vZ)*.3);
  gl_FragColor=vec4((vC*(.42+onda*.9+vVoo*1.1)+vec3(1.,.7,.4)*frente*1.6)*uForca,1.); }` });

  const holo = new THREE.Group(), solidas = [];
  for (const no of [...corpo.children]) {
    const cor = COR[no.name], destino = DESTINO[no.name];
    if (!destino) continue;
    const malhas = no.isMesh ? [no] : [...no.children];
    for (const m of malhas) {
      const g = m.geometry, { linhas, desl, eixo } = separar(g, destino, BLOCO[no.name]), pos = g.attributes.position;
      const pinta = (k) => { const c = new Float32Array(k * 3); for (let i = 0; i < k; i++) c.set(cor, i * 3); return new THREE.BufferAttribute(c, 3); };
      g.setAttribute('cor', pinta(pos.count));
      const temLuz = luz && lido + pos.count <= luz.byteLength;
      g.setAttribute('luz', new THREE.BufferAttribute(temLuz ? new Uint8Array(luz, lido, pos.count) : new Uint8Array(pos.count).fill(255), 1, true)); lido += pos.count;
      solidas.push(g);
      const h = new THREE.Mesh(g, matHolo); h.frustumCulled = false;
      const p = new Float32Array(linhas.length * 3), d = new Float32Array(linhas.length * 3), x = new Float32Array(linhas.length * 3);
      linhas.forEach((v, i) => { p.set([pos.getX(v), pos.getY(v), pos.getZ(v)], i * 3); d.set([desl[v * 3], desl[v * 3 + 1], desl[v * 3 + 2]], i * 3); x.set([eixo[v * 3], eixo[v * 3 + 1], eixo[v * 3 + 2]], i * 3); });
      const ga = new THREE.BufferGeometry();
      ga.setAttribute('position', new THREE.BufferAttribute(p, 3)); ga.setAttribute('desl', new THREE.BufferAttribute(d, 3)); ga.setAttribute('eixo', new THREE.BufferAttribute(x, 3)); ga.setAttribute('cor', pinta(linhas.length));
      const a = new THREE.LineSegments(ga, matAresta); a.frustumCulled = false;
      holo.add(h, a);

      const mat = m.material = m.material.clone();
      mat.envMap = amb; mat.envMapIntensity = 0.42;
      if (/radiador/.test(mat.name)) mat.color.multiplyScalar(0.7);
      const celula = /celula/.test(mat.name); if (celula) mat.envMapIntensity = 1.5;
      m.castShadow = m.receiveShadow = !leve; m.customDepthMaterial = sombra;
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uni);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMUM}\nattribute float luz; varying float vZ0,vLuz; varying vec3 vO;`)
          .replace('#include <begin_vertex>', 'vec3 transformed=abrir(position); vZ0=position.z; vLuz=mix(luz,1.,uExp*.6); vO=position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uVar; varying float vZ0,vLuz; varying vec3 vO;')
          .replace('#include <aomap_fragment>', 'float amb=vLuz*vLuz*1.25; reflectedLight.indirectDiffuse*=amb; reflectedLight.indirectSpecular*=amb; reflectedLight.directDiffuse*=.55+.45*vLuz;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(vZ0<uVar) discard;')
          .replace('#include <color_fragment>', celula ? `#include <color_fragment>
{ vec2 g=vO.xz/vec2(1.05,.52), w=fwidth(g), l=abs(fract(g)-.5); float some=1.-smoothstep(.25,.7,max(w.x,w.y)); // malha das células solares
  vec2 q=smoothstep(.5-w*1.4-.035,.5-w*.2-.015,l); float fio=max(q.x,q.y)*some; vec2 id=floor(g+.5); float tom=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5);
  diffuseColor.rgb*=.8+tom*.55*some; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.36,.3),fio*.55); }` : `#include <color_fragment>
{ vec3 g=vO/vec3(2.2,1.6,2.2), w=fwidth(g); float t=fract(sin(dot(floor(g),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=mix(1.,.9+t*.16,1.-smoothstep(.2,.8,max(w.x,max(w.y,w.z)))); }`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.62,.34)*exp(-(vZ0-uVar)*.7)*3.;');
      };
      m.frustumCulled = false;
      await pausa();
    }
  }
  raiz.add(corpo, holo);

  const campo = criarCampo(solidas);
  raiz.add(campo.grupo);

  // cargueiro: chega devagar e atraca na ponta dos módulos
  const nave = new THREE.Group(), pele = new THREE.MeshStandardMaterial({ color: '#e9ecf5', metalness: 0.3, roughness: 0.45, envMap: amb, envMapIntensity: 0.5 }), painel = new THREE.MeshStandardMaterial({ color: '#2b3a86', metalness: 0.4, roughness: 0.3, envMap: amb, side: THREE.DoubleSide });
  const cilindro = (r0, r1, h, x, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28).rotateZ(Math.PI / 2), mat); m.position.x = x; nave.add(m); };
  cilindro(1.9, 1.9, 4.2, 2.6, pele); cilindro(1.9, 0.9, 2.2, -0.6, pele); cilindro(0.75, 0.75, 0.8, -1.9, new THREE.MeshStandardMaterial({ color: '#555c74', metalness: 0.7, roughness: 0.4, envMap: amb }));
  for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6.4).rotateX(-Math.PI / 2), painel); q.position.set(3.2, 0, s * 5.4); nave.add(q); }
  const jatos = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7, 20, 1, true).rotateZ(Math.PI / 2).translate(-5.6, 0, 0), new THREE.ShaderMaterial({ uniforms: { uJ: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float d; void main(){ d=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uJ; varying float d; void main(){ gl_FragColor=vec4(vec3(.7,.82,1.)*pow(1.-d,2.)*uJ,1.); }' }));
  nave.add(jatos); nave.scale.setScalar(1.5); nave.visible = false; raiz.add(nave);
  const doca = new THREE.Vector3(24.6, 0, 0);

  return {
    raiz, corpo, holo, uni, campo, solidas,
    /** varredura 0 = sólida, 1 = raio-x; aberta 0..1; gramado 0..1; altura sobre o campo em metros; chega 0..1 */
    estado({ varredura, aberta, gramado, altura, chega }, dt, t) {
      uni.uVar.value = varredura <= 0 ? -200 : varredura >= 1 ? 200 : -62 + varredura * 124;
      uni.uExp.value = aberta; uni.uT.value = t;
      corpo.visible = varredura < 1; holo.visible = varredura > 0;
      campo.atualizar(gramado, altura, dt, t);
      nave.visible = chega > 0.01;
      if (nave.visible) {
        const k = 1 - (1 - Math.min(1, chega)) ** 2, falta = 1 - k;
        nave.position.copy(doca); nave.position.x += falta * 14 + Math.sin(falta * 3.14) * 9; nave.position.y += falta * falta * 58; nave.position.z += Math.sin(falta * 2.2) * 20;
        nave.rotation.set(falta * 1.1, Math.sin(falta * 2.2) * 0.35, falta * 0.18);
        jatos.material.uniforms.uJ.value = falta > 0.02 ? Math.max(0, Math.sin(t * 9) * Math.sin(t * 2.3)) * Math.min(1, falta * 8) * 0.8 : 0;
      }
    },
  };
}
