// O letreiro final: milhares de grãos que escrevem "Órbita", fogem do cursor e viram a cidade da pessoa, a Terra ou a Estação.
// A física dos grãos é feita em C++ (cpp/poeira.cpp).
import * as THREE from 'three';
import { motor } from './motor.js';

export function criarLetreiro(leve) {
  const n = motor.pronto ? (leve ? 15000 : 58000) : 0;
  const uni = { uPx: { value: 1 }, uAsp: { value: 1 }, uForca: { value: 0 }, uC: { value: new THREE.Vector2() }, uE: { value: 1 }, uT: { value: 0 } };
  const geo = new THREE.BufferGeometry();
  if (n) motor.c.poe_nascer(n);
  const at = new THREE.BufferAttribute(n ? motor.f(motor.c.poe_saida(), n * 4) : new Float32Array(4), 4); at.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('dado', at); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n || 1), 1)); geo.setAttribute('jeito', new THREE.BufferAttribute(n ? motor.f(motor.c.poe_jeito(), n) : new Float32Array(1), 1));
  const malha = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute vec4 dado; attribute float jeito; uniform float uPx,uAsp,uForca,uE,uT; uniform vec2 uC; varying vec3 c;
void main(){ float k=1./(1.-dado.z*.42); vec2 p=uC+dado.xy*k*uE; gl_Position=vec4(p.x/uAsp,p.y,0.,1.);
  gl_PointSize=uPx*(1.35+jeito*jeito*2.)*clamp(k,.6,1.7);
  float r=clamp(dado.w*.5,0.,1.); vec3 parado=mix(vec3(1.,.47,.28),vec3(1.,.95,.86),smoothstep(-.28,.22,dado.y+jeito*.1-.05));
  c=mix(parado,vec3(.5,.66,1.),r)*(.5+.5*r+.18*sin(uT*2.+jeito*40.))*clamp(.35+k*.65,.2,1.5)*uForca; }`,
    fragmentShader: 'varying vec3 c; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(c*smoothstep(.5,.12,d),1.); }' }));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); malha.frustumCulled = false; malha.renderOrder = 35; malha.visible = false;
  let forma = 0, quer = -1, gira = 0, ang = 0, relogio = 0, junta = 0;
  const alvos = n ? [0, 1, 2].map((e) => motor.f(motor.c.poe_alvo(e), n)) : [];
  const acaso = (() => { let s = 97; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

  function texto(palavra, larg) { // sorteia grãos dentro das letras
    const cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }); cv.width = 1400; cv.height = 420;
    x.font = '760 260px "Anybody Variable", sans-serif'; if ('fontStretch' in x) x.fontStretch = 'extra-expanded'; if ('letterSpacing' in x) x.letterSpacing = '-6px';
    const m = x.measureText(palavra), e = Math.min(1, 1340 / m.width); x.setTransform(e, 0, 0, e, 700, 230); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(palavra, 0, 0);
    const d = x.getImageData(0, 0, 1400, 420).data, ok = []; for (let i = 0; i < 1400 * 420; i++) if (d[i * 4 + 3] > 130) ok.push(i);
    let a = 1400, b = 0; for (const q of ok) { const c = q % 1400; if (c < a) a = c; if (c > b) b = c; } // centro real do desenho, não o da fonte
    const k = larg / (b - a), meio = (a + b) / 2;
    for (let i = 0; i < n; i++) { const q = ok[Math.floor(acaso() * ok.length)]; alvos[0][i] = ((q % 1400) + acaso() - meio) * k; alvos[1][i] = (210 - Math.floor(q / 1400) - acaso()) * k; alvos[2][i] = (acaso() - 0.5) * 0.05; }
  }
  function terra(img) {
    const w = 512, h = 256, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, R = 0.44;
    for (let i = 0; i < n; i++) {
      let a, b, tenta = 0;
      if (i % 9 === 0) { a = acaso() * 6.2832; const r = R * (1.5 + acaso() * 0.02), c = Math.cos(a) * r, s = Math.sin(a) * r; alvos[0][i] = c; alvos[1][i] = s * 0.42; alvos[2][i] = s * 0.9; continue; } // a órbita
      do { a = acaso() * 6.2832; b = Math.asin(acaso() * 2 - 1); tenta++; } while (tenta < 14 && d[(Math.floor((b / Math.PI + 0.5) * (h - 1)) * w + Math.floor((a / 6.2832) * w)) * 4 + 1] < 120);
      const o = a - Math.PI; alvos[0][i] = R * Math.cos(b) * Math.cos(o); alvos[1][i] = R * Math.sin(b); alvos[2][i] = -R * Math.cos(b) * Math.sin(o);
    }
  }
  function estacao([g]) { // sorteia grãos na superfície do modelo, mais onde há mais área
    const ix = g.index.array, p = g.attributes.position.array, nt = Math.floor(g.drawRange.count / 3), soma = new Float32Array(nt); let s = 0;
    for (let t = 0; t < nt; t++) { const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) ** 0.6; soma[t] = s; }
    for (let i = 0; i < n; i++) {
      const alvo = acaso() * s; let a = 0, b = nt - 1; while (a < b) { const m = (a + b) >> 1; if (soma[m] < alvo) a = m + 1; else b = m; }
      let r = acaso(), q = acaso(); if (r + q > 1) { r = 1 - r; q = 1 - q; } const [A, B, C] = [0, 1, 2].map((k) => ix[a * 3 + k] * 3), em = (e) => p[A + e] + (p[B + e] - p[A + e]) * r + (p[C + e] - p[A + e]) * q, k = 0.0125, X = em(0) + 8, Y = em(1), Z = em(2);
      alvos[0][i] = Z * k; alvos[1][i] = (Y * 0.82 - X * 0.57) * k; alvos[2][i] = (X * 0.82 + Y * 0.57) * k; // deitada na largura e inclinada para a câmera
    }
  }
  return {
    malha, ativo: n > 0, get forma() { return forma; },
    proxima() { quer = (forma + 1) % 4; },
    /** caixa: onde o letreiro fica na tela, em unidades de meia altura; p: 0..1 da rolagem */
    atualizar({ perto, p, caixa, cursor, asp, px, cidade, mapa, malhas, dt, t }) {
      malha.visible = n > 0 && perto; if (!malha.visible) { relogio = 0; junta = 0; return; }
      const nova = caixa.l * 1000 | 0;
      if (this.larg !== nova || quer >= 0 || (forma === 1 && this.cid !== cidade)) {
        if (quer >= 0) { motor.c.poe_estourar(n, cursor.x - caixa.x, cursor.y - caixa.y, 2.6); forma = quer; junta = 0.12; }
        this.larg = nova; this.cid = cidade; quer = -1; gira = 0;
        if (forma === 1 && cidade) texto(cidade, Math.min(caixa.l, 0.27 * cidade.length)); else if (forma === 2 && mapa) { terra(mapa); gira = 0.35; } else if (forma === 3 && malhas) { estacao(malhas); gira = 0.4; } else { forma = 0; texto('Órbita', caixa.l); }
        ang = 0;
      }
      relogio += dt; junta += (Math.min(1, p * 2.2) - junta) * (1 - Math.exp(-dt * 1.6)); ang += dt * gira;
      const e = forma >= 2 ? (asp < 0.9 ? 0.72 : 1) : 1, g = gira ? ang : Math.sin(t * 0.5) * 0.1 + cursor.x * 0.06;
      motor.c.poe_passo(n, dt, t, junta, g, (cursor.x - caixa.x) / e, (cursor.y - caixa.y) / e, cursor.vx, cursor.vy, 0.04 + (leve ? 0.26 : 0.2) * cursor.forca);
      at.needsUpdate = true; uni.uC.value.set(caixa.x, caixa.y); uni.uE.value = e; uni.uAsp.value = asp; uni.uPx.value = px * (leve ? 1.25 : 1.15); uni.uForca.value = Math.min(1, relogio * 1.5) * (leve ? 0.6 : 0.95); uni.uT.value = t;
    },
  };
}
