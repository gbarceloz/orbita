// Efeitos do espaço: trajeto de 24 horas, auroras, estrelas cadentes e a poeira que risca quando a pessoa rola rápido.
import * as THREE from 'three';

const aditivo = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

// ---------- o que a Estação desenha sobre a Terra em um dia
export function criarTrilha() {
  const g = new THREE.Group(); g.visible = false;
  const uni = { uF: { value: 0 }, uForca: { value: 0 }, uT: { value: 0 } };
  const fita = (frag, ordem) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: uni, ...aditivo, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 onde; varying vec2 v; void main(){ v=onde; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float uF,uForca,uT; varying vec2 v; void main(){ if(v.x>uF) discard; ${frag} }` })); m.frustumCulled = false; m.renderOrder = ordem; g.add(m); return m; };
  const faixa = fita('float d=1.-abs(v.y); gl_FragColor=vec4(vec3(1.,.6,.36)*smoothstep(0.,.5,d)*.055*uForca,1.);', 5);
  const linha = fita('float d=1.-abs(v.y); float cab=exp(-(uF-v.x)*70.); float corre=pow(fract(v.x*15.5-uT*.25),18.)*.5; gl_FragColor=vec4(mix(vec3(1.,.66,.42),vec3(1.,.96,.88),cab)*(smoothstep(0.,.9,d)*(.5+corre)+pow(d,3.)*cab*2.)*uForca,1.);', 6);
  const cabeca = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...aditivo, uniforms: uni, vertexShader: 'varying vec2 v; void main(){ v=position.xy; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy*.085; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform float uForca,uT; varying vec2 v; void main(){ float d=length(v); float o=fract(uT*.7); float c=smoothstep(.13,.06,d)+.02/(d*d*7.+.03)*smoothstep(1.,.2,d)+smoothstep(.03,0.,abs(d-o))*(1.-o)*.7; gl_FragColor=vec4(vec3(1.,.9,.76)*c*uForca,1.); }' }));
  cabeca.frustumCulled = false; cabeca.renderOrder = 7; g.add(cabeca);
  let pts = [];
  return {
    grupo: g,
    /** pontos: posições no chão (unidades da cena), uma por minuto */
    tracar(pontos) {
      pts = pontos;
      const n = pts.length, larguras = [[faixa, 0.2, 1.006], [linha, 0.0062, 1.012]], t = new THREE.Vector3(), l = new THREE.Vector3(), v = new THREE.Vector3();
      for (const [m, w, r] of larguras) {
        const lados = m === faixa ? 7 : 2, p = [], o = [], ix = [];
        for (let i = 0; i < n; i++) {
          t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); l.crossVectors(pts[i], t).normalize();
          for (let j = 0; j < lados; j++) { const s = (j / (lados - 1)) * 2 - 1; v.copy(pts[i]).normalize().addScaledVector(l, s * Math.tan(w)).normalize().multiplyScalar(r); p.push(v.x, v.y, v.z); o.push(i / (n - 1), s); if (i && j) { const a = i * lados + j; ix.push(a, a - 1, a - lados, a - 1, a - lados - 1, a - lados); } }
        }
        m.geometry.dispose(); m.geometry = new THREE.BufferGeometry();
        m.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); m.geometry.setAttribute('onde', new THREE.Float32BufferAttribute(o, 2)); m.geometry.setIndex(ix);
      }
    },
    atualizar(forca, f, t) {
      g.visible = forca > 0.01 && pts.length > 2;
      if (!g.visible) return;
      uni.uForca.value = forca; uni.uF.value = f; uni.uT.value = t;
      const k = Math.min(pts.length - 1.001, f * (pts.length - 1)), i = Math.floor(k);
      cabeca.position.copy(pts[i]).lerp(pts[i + 1], k - i).normalize().multiplyScalar(1.03);
    },
  };
}

// ---------- auroras: cortinas de luz em volta dos polos magnéticos
export function criarAurora() {
  const g = new THREE.Group(), uni = { uT: { value: 0 }, uForca: { value: 0 }, sol: { value: new THREE.Vector3() } }; g.visible = false;
  const mat = new THREE.ShaderMaterial({ uniforms: uni, ...aditivo, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
uniform float uT; attribute vec2 onde; varying vec2 v; varying vec3 vP; varying float vK;
void main(){ v=onde; float a=onde.x*6.28318;
  float d=.028*sin(a*5.+uT*.22)+.016*sin(a*13.-uT*.37)+.007*sin(a*31.+uT*.8);      // a cortina ondula
  float c=position.x+d; vec3 p=vec3(sin(c)*cos(a),cos(c),sin(c)*sin(a))*(1.012+onde.y*position.y);
  vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vK=position.z; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
uniform float uT,uForca; uniform vec3 sol; varying vec2 v; varying vec3 vP; varying float vK;
float r(float x){ return fract(sin(x*127.1+vK*31.7)*43758.5); }
float n(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(r(i),r(i+1.),f); }
void main(){
  float raio=n(v.x*620.+uT*.9)*.6+n(v.x*210.-uT*.5)*.4;
  float massa=smoothstep(.25,.8,n(v.x*26.+uT*.07+vK*3.));
  float h=v.y; float pe=smoothstep(0.,.07,h), some=exp(-h*(3.4-raio*1.8));
  vec3 c=mix(vec3(.18,1.,.52),vec3(.62,.28,1.),smoothstep(.22,.85,h)); c=mix(vec3(.7,1.,.8),c,smoothstep(0.,.12,h));
  float noite=1.-smoothstep(-.22,.02,dot(normalize(vP),sol));
  gl_FragColor=vec4(c*pe*some*(.25+raio*raio*1.5)*massa*noite*uForca,1.);
}` });
  const seg = 900, alt = 5;
  for (const [lat, lon] of [[80.7, -72.7], [-80.7, 107.3]]) for (const [colat, h, k] of [[0.36, 0.05, 0], [0.395, 0.036, 1], [0.335, 0.03, 2]]) {
    const p = [], o = [], ix = [];
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= alt; j++) { p.push(colat, h, k); o.push(i / seg, j / alt); if (i && j) { const a = i * (alt + 1) + j, b = a - alt - 1; ix.push(a, a - 1, b, a - 1, b - 1, b); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('onde', new THREE.Float32BufferAttribute(o, 2)); geo.setIndex(ix);
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4;
    const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)));
    g.add(m);
  }
  return { grupo: g, atualizar(forca, sol, t) { g.visible = forca > 0.01; uni.uForca.value = forca; uni.uT.value = t; uni.sol.value.copy(sol); } };
}

// ---------- estrelas cadentes: riscos no fundo do céu; a Terra os esconde
export function criarCadentes() {
  const g = new THREE.Group(), todas = [];
  for (let i = 0; i < 3; i++) {
    const u = { uA: { value: new THREE.Vector2() }, uD: { value: new THREE.Vector2() }, uK: { value: 0 }, uAsp: { value: 1 }, uForca: { value: 0 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0), new THREE.ShaderMaterial({ uniforms: u, ...aditivo,
      vertexShader: 'uniform vec2 uA,uD; uniform float uK,uAsp; varying vec2 v; void main(){ v=position.xy; vec2 n=normalize(vec2(-uD.y,uD.x)); vec2 p=uA+uD*(uK*1.25-.25*(1.-position.x))+n*position.y*.006; gl_Position=vec4(p.x/uAsp,p.y,.99994,1.); }',
      fragmentShader: 'uniform float uK,uForca; varying vec2 v; void main(){ float c=pow(v.x,3.5)*smoothstep(1.,0.,abs(v.y)); float b=sin(3.14159*clamp(uK,0.,1.)); gl_FragColor=vec4(mix(vec3(.5,.66,1.),vec3(1.),v.x)*c*b*uForca,1.); }' }));
    m.frustumCulled = false; m.renderOrder = -1; g.add(m); todas.push({ u, espera: 2 + i * 3.7, dur: 1 });
  }
  return { grupo: g, atualizar(forca, asp, dt) {
    g.visible = forca > 0.01;
    for (const c of todas) {
      c.espera -= dt; c.u.uForca.value = forca; c.u.uAsp.value = asp;
      if (c.espera <= 0) { c.u.uK.value = 0; c.dur = 0.7 + Math.random() * 0.7; c.espera = 4 + Math.random() * 8; const l = Math.random() > 0.5 ? 1 : -1, a = 0.25 + Math.random() * 0.5, t = 0.7 + Math.random() * 0.8; c.u.uA.value.set((Math.random() * 2 - 1) * asp, 0.25 + Math.random() * 0.75); c.u.uD.value.set(l * Math.cos(a) * t, -Math.sin(a) * t); c.viva = true; }
      if (c.viva) { c.u.uK.value += dt / c.dur; if (c.u.uK.value > 1) { c.viva = false; c.u.uK.value = 0; } }
    }
  } };
}

// ---------- poeira que vira risco com a velocidade da rolagem
export function criarPoeira(leve) {
  const n = leve ? 260 : 700, p = new Float32Array(n * 6), l = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = 0.16 + Math.random() ** 0.6 * 0.95, z = Math.random(); for (const k of [0, 1]) { p.set([Math.cos(a) * r, Math.sin(a) * r, z], (i * 2 + k) * 3); l[i * 2 + k] = k; } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('ponta', new THREE.BufferAttribute(l, 1));
  const u = { uZ: { value: 0 }, uV: { value: 0 } };
  const m = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ uniforms: u, ...aditivo, depthTest: false,
    vertexShader: 'attribute float ponta; uniform float uZ,uV; varying float k; void main(){ float z=fract(position.z+uZ); float d=z*1.6+.02; k=(1.-ponta*.92)*smoothstep(1.,.55,z)*smoothstep(0.,.12,z); gl_Position=projectionMatrix*vec4(position.xy*.9,-(d+ponta*(.015+uV*.42)),1.); }',
    fragmentShader: 'uniform float uV; varying float k; void main(){ gl_FragColor=vec4(vec3(.72,.8,1.)*k*uV*.75,1.); }' }));
  m.frustumCulled = false; m.renderOrder = 25; m.visible = false;
  let z = 0, v = 0;
  return { malha: m, atualizar(vel, dt) { v += (Math.min(1, Math.max(0, Math.abs(vel) - 0.35) / 2.6) - v) * (1 - Math.exp(-dt * 5)); z -= Math.sign(vel || 1) * v * dt * 0.9; m.visible = v > 0.015; u.uZ.value = ((z % 1) + 1) % 1; u.uV.value = v; } };
}
