// A Estação em peças: baixa o modelo feito no Blender, junta as malhas e pede ao C++ o traçado de cada uma.
import * as THREE from 'three';
import { lerOrb, montarOrb } from './formato.js';
import { motor } from './motor.js';

const MATERIAIS = [ // cor (linear), metal, aspereza, quanto reflete o ambiente
  ['casco', [0.78, 0.77, 0.74], 0.05, 0.5, 0.42], ['cinza', [0.42, 0.42, 0.43], 0.25, 0.45, 0.42], ['metal', [0.55, 0.54, 0.52], 0.7, 0.35, 0.5], ['vidro', [0.02, 0.03, 0.05], 0.2, 0.08, 1.2],
  ['ouro', [0.72, 0.48, 0.18], 0.8, 0.38, 0.6], ['celula', [0.022, 0.032, 0.12], 0.35, 0.28, 1.5], ['cobre', [0.62, 0.27, 0.09], 0.45, 0.42, 0.5], ['radiador', [0.44, 0.45, 0.46], 0, 0.42, 0.35]];

async function baixar() {
  const r = await fetch('./models/estacao.orb'); if (!r.ok) throw new Error('modelo da Estação não veio');
  const cru = await r.arrayBuffer(), b = new Uint8Array(cru, 0, 2);
  const buf = b[0] === 0x1f && b[1] === 0x8b ? await new Response(new Blob([cru]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : cru;
  const o = lerOrb(buf), m = montarOrb(o); const luz = new Uint8Array(buf, o.fim, m.nv); for (let i = 0; i < m.nv; i++) m.jeito[i * 4 + 2] = luz[i];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(m.nor, 4, true)); geo.setAttribute('jeito', new THREE.BufferAttribute(m.jeito, 4)); geo.setIndex(new THREE.BufferAttribute(m.ind, 1));
  geo.setDrawRange(0, m.corte); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 90);
  return { geo, pecas: m.pecas, ordem: o.ordem, geos: o.geos };
}
let tudo;
export const carregarPecas = () => (tudo ??= baixar());

/** O desenho técnico: quinas emendadas em traços. Sem o motor em C++, devolve nulo e o desenho não aparece. */
export function tracar({ geos, pecas }) {
  if (!motor.pronto) return null;
  const c = motor.c, porGeo = geos.map((g) => {
    motor.f(c.tra_pontos(), g.pos.length).set(g.pos); new Uint16Array(motor.mem, c.tra_indices(), g.ind.length).set(g.ind);
    const n = Math.max(0, c.tra_extrair(g.pos.length / 3, g.ind.length, Math.cos(0.6), 0.35)); return { n, s: motor.f(c.tra_saida(), n * 12).slice(), nor: motor.f(c.tra_normais(), n * 3).slice() };
  });
  const total = pecas.reduce((s, p) => s + porGeo[p.geo].n, 0), pos = new Float32Array(total * 6), nor = new Int8Array(total * 8), t = new Float32Array(total * 6), id = new Uint8Array(total * 2); let k = 0;
  pecas.forEach((p, i) => {
    const { n, s, nor: N } = porGeo[p.geo], G = p.giro;
    for (let j = 0; j < n; j++) for (let l = 0; l < 2; l++, k++) {
      const o = j * 12 + l * 6; for (let e = 0; e < 3; e++) { pos[k * 3 + e] = p.de[e] + G[e] * s[o] + G[3 + e] * s[o + 1] + G[6 + e] * s[o + 2]; nor[k * 4 + e] = 127 * Math.max(-1, Math.min(1, G[e] * N[j * 3] + G[3 + e] * N[j * 3 + 1] + G[6 + e] * N[j * 3 + 2])); t[k * 3 + e] = s[o + 3 + e]; }
      id[k] = i;
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('fora', new THREE.BufferAttribute(nor, 4, true)); geo.setAttribute('traco', new THREE.BufferAttribute(t, 3)); geo.setAttribute('peca', new THREE.BufferAttribute(id, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200); return geo;
}

/** Onde cada peça está agora: três linhas da matriz e o estado dela, lidos de uma textura. */
export const GLSL_POSE = /* glsl */`
uniform highp sampler2D uPecas;
void pose(float id, inout vec3 p, inout vec3 n, out vec4 est){ int i=int(id+.5); vec4 a=texelFetch(uPecas,ivec2(0,i),0),b=texelFetch(uPecas,ivec2(1,i),0),c=texelFetch(uPecas,ivec2(2,i),0); est=texelFetch(uPecas,ivec2(3,i),0);
  vec4 q=vec4(p,1.); p=vec3(dot(a,q),dot(b,q),dot(c,q)); n=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n)); }`;

/** Material único da Estação: a cor e o brilho de cada parte vêm de uma tabela. */
export function materialSolido({ uni, amb } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 1 }); if (amb) { mat.envMap = amb; mat.envMapIntensity = 1; }
  const v3 = (i) => new THREE.Vector4(...MATERIAIS[i][1], MATERIAIS[i][4]), tab = { uCorM: { value: MATERIAIS.map((_, i) => v3(i)) }, uMet: { value: MATERIAIS.map((m) => new THREE.Vector2(m[2], m[3])) } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni, tab);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 jeito; varying float vZ0,vLuz; varying vec3 vO; flat varying int vM;`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal=normal, transformed=position; vZ0=position.z; vO=position; vM=int(jeito.y+.5); vLuz=jeito.z/255.;`)
      .replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uCorM[8]; uniform vec2 uMet[8]; varying float vZ0,vLuz; varying vec3 vO; flat varying int vM;${uni ? 'uniform float uVar;' : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${uni ? 'if(vZ0<uVar) discard;' : ''}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb=uCorM[vM].rgb;
if(vM==5){ vec2 g=vO.xz/vec2(1.05,.52), w=fwidth(g), l=abs(fract(g)-.5); float some=1.-smoothstep(.25,.7,max(w.x,w.y)); // malha das células solares
  vec2 q=smoothstep(.5-w*1.4-.035,.5-w*.2-.015,l); float fio=max(q.x,q.y)*some; float tom=fract(sin(dot(floor(g+.5),vec2(12.9,78.2)))*43758.5); diffuseColor.rgb*=.8+tom*.55*some; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.36,.3),fio*.55); }
else if(vM==0){ vec3 g=vO/vec3(1.1,.9,1.1), w=fwidth(g); float t=fract(sin(dot(floor(g),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=mix(1.,.93+t*.11,1.-smoothstep(.2,.8,max(w.x,max(w.y,w.z)))); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=uMet[vM].y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=uMet[vM].x;')
      .replace('#include <aomap_fragment>', 'float amb=vLuz*vLuz*.95+vLuz*.45; reflectedLight.indirectDiffuse*=amb*uCorM[vM].a; reflectedLight.indirectSpecular*=amb*uCorM[vM].a; reflectedLight.directDiffuse*=.6+.4*vLuz;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${uni ? 'totalEmissiveRadiance+=vec3(.36,.62,1.)*exp(-(vZ0-uVar)*.7)*3.;' : ''}`);
  };
  mat.customProgramCacheKey = () => `estacao-${uni ? 'corte' : 'fixa'}-${amb ? 1 : 0}`;
  return mat;
}
