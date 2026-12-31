// Peças do cenário: o Sol com reflexos na lente, a janela da cúpula, o esquema da sombra e as nuvens do mergulho.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const aditivo = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const quad = new THREE.PlaneGeometry(2, 2);

// ---------- Sol
export function criarSol() {
  const g = new THREE.Group();
  const vert = /* glsl */`
uniform vec2 uTam; uniform float uAsp; uniform vec4 uCentro; varying vec2 vU;
void main(){ vU=position.xy; gl_Position=vec4(uCentro.xy*uCentro.w+position.xy*uTam*vec2(1./uAsp,1.)*uCentro.w,uCentro.zw); }`;
  const uni = (tam) => ({ uTam: { value: new THREE.Vector2(...tam) }, uAsp: { value: 1 }, uCentro: { value: new THREE.Vector4(0, 0, 0, 1) }, uForca: { value: 0 }, uT: { value: 0 } });
  const mat = (tam, frag, o = {}) => new THREE.ShaderMaterial({ uniforms: uni(tam), vertexShader: vert, fragmentShader: `uniform float uForca,uT; varying vec2 vU;\n${frag}`, ...aditivo, ...o });
  // o disco fica no fundo do céu: a Terra o esconde de verdade
  const disco = new THREE.Mesh(quad, mat([1.5, 1.5], `void main(){ float d=length(vU); float a=atan(vU.y,vU.x);
    float raios=.75+.25*sin(a*6.+uT*.12)*sin(a*17.-uT*.2);
    float c=smoothstep(.045,.03,d)*1.4+.035/(d*d*26.+.03)*smoothstep(1.,.1,d)+pow(max(1.-d,0.),3.)*.22*raios;
    gl_FragColor=vec4(vec3(1.,.86,.66)*c*uForca,1.); }`));
  // o clarão é luz espalhada na lente: aparece por cima de tudo
  const clarao = new THREE.Mesh(quad, mat([3.4, .9], `void main(){ vec2 p=vU; float f=exp(-abs(p.y)*70.)*pow(max(1.-abs(p.x),0.),2.6);
    float h=pow(max(1.-length(p*vec2(1.,.55)),0.),4.)*.22; gl_FragColor=vec4((vec3(1.,.6,.36)*f*.55+vec3(1.,.55,.32)*h)*uForca,1.); }`, { depthTest: false }));
  const fantasmas = [[-.35, .10, [.5, .6, 1.]], [-.7, .055, [1., .6, .4]], [-1.15, .17, [.35, .55, 1.]], [.45, .04, [1., .8, .6]]].map(([onde, tam, cor]) => {
    const m = new THREE.Mesh(quad, mat([tam, tam], `void main(){ float d=length(vU); gl_FragColor=vec4(vec3(${cor.map((v) => v.toFixed(2))})*(smoothstep(1.,.86,d)*.05+smoothstep(.1,0.,abs(d-.88))*.05)*uForca,1.); }`, { depthTest: false }));
    m.userData.onde = onde; return m;
  });
  const todos = [disco, clarao, ...fantasmas];
  todos.forEach((m, i) => { m.frustumCulled = false; m.renderOrder = i ? 20 : -1; g.add(m); });
  const v = new THREE.Vector4();
  return {
    grupo: g, x: 0, y: 0,
    atualizar(cam, sol, aspecto, forca, t) {
      v.set(sol.x * 100 + cam.position.x, sol.y * 100 + cam.position.y, sol.z * 100 + cam.position.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
      const atras = v.w <= 0, x = v.x / v.w, y = v.y / v.w; this.x = x; this.y = y;
      // quanto do Sol está acima da borda da Terra?
      const r = cam.position.length(), cz = cam.position.dot(sol) / r, borda = -Math.sqrt(Math.max(0, 1 - 1 / (r * r)));
      const vis = THREE.MathUtils.smoothstep(cz, borda - 0.012, borda + 0.035);
      const naTela = THREE.MathUtils.smoothstep(1.7 - Math.max(Math.abs(x), Math.abs(y)), 0, 0.7);
      g.visible = !atras && forca > 0.01;
      if (!g.visible) return 0;
      for (const m of todos) {
        const u = m.material.uniforms, k = m.userData.onde;
        u.uAsp.value = aspecto; u.uT.value = t;
        u.uCentro.value.set(k ? x * (1 + k * 1.6) : x, k ? y * (1 + k * 1.6) : y, m === disco ? 0.99995 : 0, 1);
        u.uForca.value = m === disco ? forca : forca * vis * naTela;
      }
      return vis * naTela * forca;
    },
  };
}

// ---------- cúpula: uma janela redonda e seis em volta, recortadas numa chapa
export function criarCupula() {
  const g = new THREE.Group();
  const aco = new THREE.MeshStandardMaterial({ color: '#141a2b', metalness: 0.35, roughness: 0.62 });
  const claro = new THREE.MeshStandardMaterial({ color: '#303850', metalness: 0.5, roughness: 0.45 });
  const chapa = new THREE.Shape(); chapa.absarc(0, 0, 4.2, 0, Math.PI * 2);
  const centro = new THREE.Path(); centro.absarc(0, 0, 0.62, 0, Math.PI * 2, true); chapa.holes.push(centro);
  const janela = (a) => {
    const p = new THREE.Path(), r0 = 0.98, r1 = 1.92, f0 = 0.38, f1 = 0.44;
    p.moveTo(r0 * Math.cos(a - f0), r0 * Math.sin(a - f0));
    p.lineTo(r1 * Math.cos(a - f1), r1 * Math.sin(a - f1));
    p.absarc(0, 0, r1, a - f1, a + f1, false);
    p.lineTo(r0 * Math.cos(a + f0), r0 * Math.sin(a + f0));
    p.absarc(0, 0, r0, a + f0, a - f0, true);
    return p;
  };
  for (let i = 0; i < 6; i++) chapa.holes.push(janela((i * Math.PI) / 3));
  let geo = new THREE.ExtrudeGeometry(chapa, { depth: 0.16, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 72 });
  // as janelas laterais dobram para trás, como numa cúpula
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); p.setZ(i, p.getZ(i) + Math.max(0, r - 0.86) ** 1.25 * 0.62); }
  geo = toCreasedNormals(geo, 0.7);
  g.add(new THREE.Mesh(geo, aco));
  const z = (r) => Math.max(0, r - 0.86) ** 1.25 * 0.62 + 0.2;
  const aro = new THREE.Mesh(new THREE.TorusGeometry(0.665, 0.03, 12, 96), claro); aro.position.z = 0.2; g.add(aro);
  const paraf = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 8), claro, 24 + 36), m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  let n = 0;
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; m.compose(new THREE.Vector3(0.78 * Math.cos(a), 0.78 * Math.sin(a), 0.215), q, new THREE.Vector3(1, 1, 1)); paraf.setMatrixAt(n++, m); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const a = ((i + 0.5) * Math.PI) / 3, r = 1.05 + j * 0.16; m.compose(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z(r)), q, new THREE.Vector3(1, 1, 1)); paraf.setMatrixAt(n++, m); }
  g.add(paraf);
  for (let i = 0; i < 6; i++) { // travas entre as janelas
    const a = ((i + 0.5) * Math.PI) / 3, b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.05), claro);
    b.position.set(1.5 * Math.cos(a), 1.5 * Math.sin(a), z(1.5) + 0.03); b.rotation.z = a; g.add(b);
  }
  const vidro = new THREE.Mesh(new THREE.CircleGeometry(0.64, 64), new THREE.ShaderMaterial({ ...aditivo, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 v; void main(){ float a=smoothstep(.02,0.,abs(v.x*.8+v.y-1.18))*.05+smoothstep(.05,0.,abs(v.x*.8+v.y-1.05))*.03; gl_FragColor=vec4(vec3(.7,.82,1.)*a,1.); }' }));
  vidro.position.z = 0.06; g.add(vidro);
  g.visible = false;
  return g;
}

// ---------- por que dá para ver: raios de Sol, sombra e órbita, vistos de lado
export function criarSombra() {
  const g = new THREE.Group(); g.visible = false;
  const R = 1.24, uni = { uT: { value: 0 }, uForca: { value: 0 }, uAng: { value: 0 } };
  // raios paralelos; quem bate na Terra para ali, e a falta deles é a sombra
  const n = 74, seg = 60, v = [], k = [];
  for (let i = 0; i < n; i++) {
    const y = -3.1 + (6.2 * i) / (n - 1), x0 = 6, x1 = Math.abs(y) < 1 ? Math.sqrt(1 - y * y) : -7;
    for (let j = 0; j < seg; j++) { const a = x0 + ((x1 - x0) * j) / seg, b = x0 + ((x1 - x0) * (j + 1)) / seg; v.push(a, y, 0, b, y, 0); k.push(i, i); }
  }
  const gr = new THREE.BufferGeometry();
  gr.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gr.setAttribute('raio', new THREE.Float32BufferAttribute(k, 1));
  const raios = new THREE.LineSegments(gr, new THREE.ShaderMaterial({ uniforms: uni, ...aditivo,
    vertexShader: 'attribute float raio; varying float vX; varying float vR; void main(){ vX=position.x; vR=raio; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uT,uForca; varying float vX; varying float vR;
void main(){ float f=fract(sin(vR*91.7)*437.5); float p=fract(vX*.16+uT*(.16+f*.06)+f); float pulso=pow(1.-p,9.); gl_FragColor=vec4(vec3(1.,.72,.42)*(.13+pulso*.85)*uForca,1.); }` }));
  // órbita: clara no Sol, apagada na sombra
  const vo = []; for (let i = 0; i <= 400; i++) { const a = (i / 400) * Math.PI * 2; vo.push(R * Math.cos(a), R * Math.sin(a), 0); }
  const orb = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(vo, 3)), new THREE.ShaderMaterial({ uniforms: uni, ...aditivo,
    vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uForca; varying vec3 v; void main(){ float s=(v.x<0.&&abs(v.y)<1.)?.16:.95; gl_FragColor=vec4(vec3(1.,.8,.62)*s*uForca,1.); }' }));
  const ponto = (cor, tam) => new THREE.Mesh(quad, new THREE.ShaderMaterial({ ...aditivo, depthTest: false, uniforms: { uB: { value: 1 }, uTam: { value: tam }, uCor: { value: new THREE.Color(cor) } },
    vertexShader: 'uniform float uTam; varying vec2 v; void main(){ v=position.xy; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy*uTam; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform float uB; uniform vec3 uCor; varying vec2 v; void main(){ float d=length(v); float c=smoothstep(.12,.07,d)+.03/(d*d*9.+.03)*smoothstep(1.,.2,d); float r=smoothstep(.012,0.,abs(v.y))*smoothstep(.9,0.,abs(v.x))+smoothstep(.012,0.,abs(v.x))*smoothstep(.9,0.,abs(v.y)); gl_FragColor=vec4(uCor*(c+r*.5)*uB,1.); }' }));
  const nave = ponto('#fff1da', 0.3), gente = ponto('#ffb98a', 0.09);
  // da pessoa até a Estação
  const olhar = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: '#ffb98a', ...aditivo, toneMapped: false }));
  const chao = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: '#8f9be8', ...aditivo, toneMapped: false }));
  g.add(raios, orb, olhar, chao, nave, gente);
  [raios, orb, olhar, chao, nave, gente].forEach((o) => { o.frustumCulled = false; });
  // alça para arrastar a Estação pela órbita
  const alca = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.094, 48), new THREE.MeshBasicMaterial({ color: '#fff1da', ...aditivo, toneMapped: false })); alca.frustumCulled = false; g.add(alca);
  // a pessoa está 16° dentro da noite
  const aG = Math.PI / 2 + 0.28, G = new THREE.Vector3(Math.cos(aG) * 1.004, Math.sin(aG) * 1.004, 0), T = new THREE.Vector3(-Math.sin(aG), Math.cos(aG), 0);
  gente.position.copy(G);
  const c = chao.geometry.attributes.position; c.setXYZ(0, G.x - T.x * 0.9, G.y - T.y * 0.9, 0); c.setXYZ(1, G.x + T.x * 0.9, G.y + T.y * 0.9, 0);
  return {
    grupo: g, G,
    /** f: 0..1 ao longo do trajeto. Devolve o brilho que a pessoa vê. */
    atualizar(forca, f, t) {
      g.visible = forca > 0.01;
      if (!g.visible) return 0;
      uni.uForca.value = forca; uni.uT.value = t;
      const a = 0.35 + f * (Math.PI / 2 + 0.95), x = R * Math.cos(a), y = R * Math.sin(a);
      const luz = x > 0 ? 1 : THREE.MathUtils.smoothstep(y, 1, 1.035);
      const acima = THREE.MathUtils.smoothstep((x - G.x) * G.x + (y - G.y) * G.y, -0.01, 0.04);
      nave.position.set(x, y, 0); alca.position.set(x, y, 0); this.seg = (this.seg ?? 0) + ((this.pega ? 1 : 0) - (this.seg ?? 0)) * 0.15; alca.scale.setScalar(1.05 + Math.sin(t * 2.6) * 0.09 + this.seg * 0.5); alca.material.opacity = forca * (0.35 + this.seg * 0.6);
      nave.material.uniforms.uB.value = forca * (0.12 + luz * 1.1);
      gente.material.uniforms.uB.value = forca * 1.4;
      const p = olhar.geometry.attributes.position; p.setXYZ(0, G.x, G.y, 0); p.setXYZ(1, x, y, 0); p.needsUpdate = true;
      olhar.material.opacity = forca * acima * (0.08 + luz * 0.8);
      chao.material.opacity = forca * 0.4;
      return luz * acima;
    },
  };
}

// ---------- mergulho nas nuvens
export function criarNuvens() {
  const n = 256, d = new Uint8Array(n * n * 4);
  // ruído que se repete sem emenda, em quatro oitavas
  const camada = (f, s) => { const g = new Float32Array(f * f); let k = s; for (let i = 0; i < g.length; i++) { k = (k * 16807) % 2147483647; g[i] = k / 2147483647; } return (x, y) => { const u = (x / n) * f, v = (y / n) * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), q = (p, r) => g[(((r % f) + f) % f) * f + (((p % f) + f) % f)]; return (q(i, j) * (1 - sa) + q(i + 1, j) * sa) * (1 - sb) + (q(i, j + 1) * (1 - sa) + q(i + 1, j + 1) * sa) * sb; }; };
  const o = [4, 8, 16, 32, 64].map((f, i) => camada(f, 11 + i * 7));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, a = 0.5; for (const c of o) { v += c(x, y) * a; a *= 0.5; } d.fill(Math.round(v * 255), (y * n + x) * 4, (y * n + x) * 4 + 4); }
  const tex = new THREE.DataTexture(d, n, n); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  const uni = { uR: { value: tex }, uP: { value: 0 }, uAsp: { value: 1 }, uT: { value: 0 }, uFim: { value: 0 }, uFlu: { value: null } };
  const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D uR,uFlu; uniform float uP,uAsp,uT,uFim; varying vec2 v;
void main(){
  vec4 fl=texture2D(uFlu,v*.5+.5); float abre=clamp((fl.r+fl.g)*.9,0.,.92); // o cursor abre caminho nas nuvens
  vec2 p=v*vec2(uAsp,1.)-fl.ba*.012; vec3 cor=vec3(0.); float a=0.;
  for(int i=0;i<5;i++){
    float f=fract(float(i)*.2+uP*1.5); float z=mix(3.2,.12,f);
    vec2 q=p*z*.32+vec2(float(i)*.37+uT*.004,float(i)*.61);
    float r=texture2D(uR,q).r*.68+texture2D(uR,q*2.7+.3).r*.32;
    float d=smoothstep(.41,.62,r)*smoothstep(0.,.3,f)*smoothstep(1.,.72,f)*smoothstep(float(i)*.05,.2+float(i)*.05,uP)*(1.-abre);
    vec3 c=mix(vec3(.16,.2,.42),vec3(1.,.74,.6),smoothstep(.38,.72,r+v.y*.1-uP*.06));
    cor=mix(cor,c,d); a=a+d*(1.-a);
  }
  vec3 ceu=mix(vec3(.60,.46,.52),vec3(.13,.2,.42),smoothstep(-1.,1.,v.y));
  cor=mix(mix(ceu,cor/max(a,.001),smoothstep(0.,.08,a)),ceu,uFim); a=max(a*.96,uFim);
  gl_FragColor=vec4(cor,a);
}` }));
  m.frustumCulled = false; m.renderOrder = 30; m.visible = false;
  return { malha: m, uni };
}
