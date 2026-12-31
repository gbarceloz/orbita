// A névoa luminosa: o cursor, o Sol e a rolagem sopram; a conta do fluido é feita em C++ (cpp/fluido.cpp).
import * as THREE from 'three';
import { motor } from './motor.js';
import { GLSL_NEVOA } from './acabamento.js';

export function criarNevoa(leve) {
  const tam = motor.pronto ? motor.c.flu_tamanho(leve ? 96 : 176, leve ? 96 : 100) : 4004, L = Math.floor(tam / 1000), A = tam % 1000;
  const dados = motor.pronto ? new Uint16Array(motor.mem, motor.c.flu_saida(), L * A * 4) : new Uint16Array(L * A * 4);
  const tex = new THREE.DataTexture(dados, L, A, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const px = new THREE.Vector2(1.5 / L, 1.5 / A), uni = { flu: { value: tex }, fpx: { value: px }, forca: { value: 0 } };
  // só nos aparelhos leves, que não passam pelo acabamento
  const malha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `uniform sampler2D flu; uniform vec2 fpx; uniform float forca; varying vec2 v; ${GLSL_NEVOA} void main(){ gl_FragColor=vec4(nevoa(flu,v,fpx)*forca,1.); }` }));
  malha.frustumCulled = false; malha.renderOrder = 40; malha.visible = false;
  let energia = 0, parada = true;
  return {
    tex, px, malha, get viva() { return energia > 0.0008; },
    /** Sopra em (x, y), de 0 a 1 com y para cima; (fx, fy) em telas por segundo. */
    soprar(x, y, fx, fy, raio, quente, fria) { if (!motor.pronto) return; motor.c.flu_soprar(x, y, fx, fy, raio, quente, fria); energia = Math.max(energia, 0.01); },
    passo(dt, forca, semPosProcesso) {
      if (!motor.pronto) return;
      if (energia > 0.0002 || !parada) { energia = motor.c.flu_passo(dt, 0.62, 0.16); parada = energia < 0.0002; tex.needsUpdate = true; }
      uni.forca.value = forca; malha.visible = semPosProcesso && forca > 0.01 && energia > 0.0008;
    },
  };
}
