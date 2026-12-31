// A rede: linhas de luz entre satélites vizinhos, em volta de onde o cursor aponta. Os vizinhos são achados em C++ (cpp/rede.cpp).
import * as THREE from 'three';
import { motor } from './motor.js';

export function criarLigacoes() {
  const uni = { uT: { value: 0 }, uForca: { value: 0 } }, geo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(motor.pronto ? motor.f(motor.c.rede_saida(), 6000 * 8) : new Float32Array(8), 4); at.setUsage(THREE.DynamicDrawUsage);
  const malha = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 dado; varying vec3 v; void main(){ int i=gl_VertexID; v=vec3(float(i-2*(i/2)),fract(sin(float(i/2)*12.9898)*43758.5),dado.w); gl_Position=projectionMatrix*modelViewMatrix*vec4(dado.xyz,1.); }',
    fragmentShader: 'uniform float uT,uForca; varying vec3 v; void main(){ float p=fract(uT*(.35+v.y*.5)+v.y*7.); float d=abs(v.x-p); float pulso=exp(-d*d*180.); gl_FragColor=vec4(mix(vec3(.42,.52,1.),vec3(1.,.9,.78),pulso)*(v.z*1.15+pulso*v.z*3.2)*uForca,1.); }' }));
  geo.setDrawRange(0, 0); geo.setAttribute('dado', at); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6000 * 2), 1)); // o three.js só usa a contagem
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); malha.frustumCulled = false; malha.visible = false; malha.renderOrder = 3;
  const foco = new THREE.Vector3(0, 0, 1);
  return {
    malha, foco,
    atualizar(globo, forca, abertura, alvo, dt, t) {
      malha.visible = motor.pronto && forca > 0.01 && globo.sats.length > 0;
      if (!malha.visible) return;
      foco.lerp(alvo, 1 - Math.exp(-dt * 7)).normalize();
      const n = motor.c.rede_ligar(globo.sats.length, 4, foco.x, foco.y, foco.z, abertura, 0.062);
      geo.setDrawRange(0, n * 2); at.clearUpdateRanges(); at.addUpdateRange(0, n * 8); at.needsUpdate = n > 0;
      uni.uT.value = t; uni.uForca.value = forca;
    },
  };
}
