// Campo de futebol em escala real (105 × 68 m), com um jogo rolando e a sombra da Estação em cima.
import * as THREE from 'three';
import { motor } from './motor.js';

const semente = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

export function criarCampo(malhas) {
  const g = new THREE.Group(); g.visible = false;
  const uni = { uForca: { value: 0 }, uT: { value: 0 }, uAltura: { value: 40 } };

  const gramado = new THREE.Mesh(new THREE.PlaneGeometry(88, 124).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 m; void main(){ m=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
uniform float uForca; varying vec2 m;
float L(float d){ float w=fwidth(d); return 1.-smoothstep(.13,.13+w*1.3,abs(d)); }
float cx(vec2 p,vec2 h){ vec2 q=abs(p)-h; return length(max(q,0.))+min(max(q.x,q.y),0.); }
void main(){
  vec2 p=m, a=vec2(abs(p.x),abs(p.y));
  float dentro=step(a.x,34.)*step(a.y,52.5);
  float faixa=smoothstep(-.04,.04,sin(p.y*3.14159/5.25));
  vec3 cor=mix(vec3(.018,.105,.05),vec3(.032,.165,.078),faixa)*(1.-.25*(1.-dentro));
  cor*=1.18-dot(p/vec2(44.,62.),p/vec2(44.,62.))*.5;                      // refletores no meio
  float l=L(cx(p,vec2(34.,52.5)));
  l=max(l,L(p.y)*dentro); l=max(l,L(length(p)-9.15)); l=max(l,1.-smoothstep(.3,.5,length(p)));
  vec2 q=vec2(p.x,a.y-52.5);
  l=max(l,L(cx(q+vec2(0.,8.25),vec2(20.16,8.25)))); l=max(l,L(cx(q+vec2(0.,2.75),vec2(9.16,2.75))));
  l=max(l,L(length(q+vec2(0.,11.))-9.15)*step(q.y,-16.5)); l=max(l,1.-smoothstep(.3,.5,length(q+vec2(0.,11.))));
  l=max(l,L(length(a-vec2(34.,52.5))-1.)*dentro);
  float r=length(p/vec2(44.,62.)), f=uForca*1.5-r;                         // o campo se abre do centro para fora
  float ver=smoothstep(0.,.14,f), frente=exp(-f*f*220.);
  cor=mix(cor,vec3(.86,.95,.88)*.85,l*.95)+vec3(.5,1.,.7)*frente*.35;
  float borda=smoothstep(0.,-7.,cx(p,vec2(43.,61.)));
  gl_FragColor=vec4(cor,ver*borda);
  #include <colorspace_fragment>
}` }));
  gramado.renderOrder = 1; g.add(gramado);

  // sombra: a própria Estação achatada no chão; o estêncil impede que as partes sobrepostas escureçam duas vezes
  const mSombra = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    vertexShader: 'uniform float uAltura; varying vec2 m; void main(){ vec3 p=position; float h=p.y+uAltura; p.x+=h*.16; p.z+=h*.1; p.y=.06; m=p.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform float uForca,uAltura; varying vec2 m; void main(){ if(abs(m.x)>43.||abs(m.y)>61.) discard; gl_FragColor=vec4(0.,.01,.02,smoothstep(.5,1.,uForca)*mix(.62,.3,smoothstep(12.,55.,uAltura))); }',
  });
  for (const geo of malhas) { const m = new THREE.Mesh(geo, mSombra); m.frustumCulled = false; m.renderOrder = 2; g.add(m); }

  // traves
  const v = [];
  for (const s of [-1, 1]) { const z = 52.5 * s, f = z + 2 * s, a = 3.66, h = 2.44; for (const [p, q] of [[[-a, 0, z], [-a, h, z]], [[a, 0, z], [a, h, z]], [[-a, h, z], [a, h, z]], [[-a, h, z], [-a, 0, f]], [[a, h, z], [a, 0, f]], [[-a, 0, f], [a, 0, f]]]) v.push(...p, ...q); }
  const traves = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, toneMapped: false }));
  g.add(traves);

  // 22 jogadores de 1,80 m
  const luz = { transparent: true, toneMapped: false };
  const corpo = new THREE.CapsuleGeometry(0.42, 1.0, 3, 8).translate(0, 0.92, 0);
  const jog = new THREE.InstancedMesh(corpo, new THREE.MeshBasicMaterial(luz), 22); jog.frustumCulled = false; jog.renderOrder = 4;
  const pes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.8, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#00100a', opacity: 0.5, ...luz }), 22); pes.frustumCulled = false; pes.renderOrder = 3;
  const bola = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', ...luz })); bola.renderOrder = 4;
  g.add(pes, jog, bola);
  const forma = [[0, -49], [-22, -34], [-8, -37], [8, -37], [22, -34], [-15, -20], [0, -24], [15, -20], [-20, -6], [0, -4], [20, -6]];
  const c1 = new THREE.Color('#ffb98a'), c2 = new THREE.Color('#8fa8ff'), ac = semente(91);
  const time = [...forma.map(([x, z]) => ({ x, z })), ...forma.map(([x, z]) => ({ x: -x, z: -z }))].map((p, i) => ({ ...p, cx: p.x, cz: p.z, a: ac() * 6.28, w: 0.5 + ac() * 0.6, gol: i % 11 === 0 }));
  time.forEach((_, i) => jog.setColorAt(i, i < 11 ? c1 : c2));
  const jogada = { de: 9, para: 20, t: 0, dur: 1 }, b = { x: 0, z: 0 }, m = new THREE.Matrix4();
  const passar = () => { jogada.de = jogada.para; let k; do k = Math.floor(ac() * 22); while (k === jogada.de || time[k].gol || Math.hypot(time[k].cx - time[jogada.de].cx, time[k].cz - time[jogada.de].cz) > 34); jogada.para = k; jogada.t = 0; jogada.dur = 0.9 + Math.hypot(time[k].cx - b.x, time[k].cz - b.z) / 22; };

  // confetes do gol, com a queda calculada em C++
  const nc = motor.pronto ? 1600 : 0, gc = new THREE.BufferGeometry(), dc = new THREE.InterleavedBuffer(nc ? motor.f(motor.c.cor_confetes(), nc * 8) : new Float32Array(8), 8); dc.setUsage(THREE.DynamicDrawUsage);
  gc.setAttribute('position', new THREE.InterleavedBufferAttribute(dc, 3, 0)); gc.setAttribute('giro', new THREE.InterleavedBufferAttribute(dc, 1, 3)); gc.setAttribute('idade', new THREE.InterleavedBufferAttribute(dc, 1, 7));
  const conf = new THREE.Points(gc, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uEsc: { value: 1 } },
    vertexShader: 'attribute float giro,idade; uniform float uEsc; varying vec4 c; varying float g; void main(){ float i=fract(float(gl_VertexID)*.61803); g=giro; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(2.,uEsc*.85/-mv.z)*(.75+i*.6); vec3 k=i<.34?vec3(1.,.72,.54):i<.67?vec3(.56,.66,1.):vec3(1.,.96,.86); c=vec4(k*(.62+.5*abs(sin(giro))),idade>0.?smoothstep(5.5,4.2,idade):0.); if(idade<=0.) gl_Position=vec4(2.,2.,2.,1.); }',
    fragmentShader: 'varying vec4 c; varying float g; void main(){ vec2 p=gl_PointCoord-.5; float s=sin(g*.7),k=cos(g*.7); p=vec2(p.x*k-p.y*s,p.x*s+p.y*k); if(abs(p.x)>.42||abs(p.y)>.24*abs(cos(g))+.05) discard; gl_FragColor=c; }' }));
  conf.frustumCulled = false; conf.renderOrder = 6; g.add(conf);
  // anel onde a pessoa mirou
  const mira = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4df', transparent: true, depthWrite: false, toneMapped: false })); mira.renderOrder = 4; mira.visible = false; g.add(mira);
  const vb = nc ? motor.f(motor.c.cor_bola(), 12) : null;
  let chute = null, festa = 0, tMira = 9;

  return {
    grupo: g, gols: 0, malhaConf: conf,
    /** A pessoa tocou em (x, z), em metros. Perto do gol, a bola vai para dentro dele. */
    chutar(x, z) {
      if (Math.abs(x) > 36 || Math.abs(z) > 58) return false;
      const gol = Math.abs(z) > 41 && Math.abs(x) < 13; if (gol) { x = Math.max(-2.9, Math.min(2.9, x)); z = Math.sign(z) * 54; }
      mira.position.set(x, 0.12, z); tMira = 0;
      if (!vb) { jogada.t = 0; return true; }
      vb[0] = bola.position.x; vb[1] = Math.max(0.22, bola.position.y); vb[2] = bola.position.z; vb[7] = 0;
      const d = Math.hypot(x - vb[0], z - vb[2]); motor.c.cor_chutar(x, z, 0.55 + d / 34, (Math.random() - 0.5) * 0.5); chute = { gol, t: 0, feito: false };
      return true;
    },
    atualizar(forca, altura, dt, t) {
      g.visible = forca > 0.01;
      if (!g.visible) return;
      uni.uForca.value = forca; uni.uT.value = t; uni.uAltura.value = altura; g.position.y = -altura;
      const op = Math.max(0, Math.min(1, forca * 3 - 1.6));
      jog.material.opacity = op; pes.material.opacity = op * 0.5; bola.material.opacity = traves.material.opacity = op;
      tMira += dt; mira.visible = tMira < 0.9 && op > 0.1; if (mira.visible) { mira.scale.setScalar(1 + tMira * 5); mira.material.opacity = (1 - tMira / 0.9) * op; }
      if (chute) { // bola solta: quem manda é a física
        chute.t += dt; motor.c.cor_voar(Math.min(dt, 0.05)); b.x = vb[0]; b.z = vb[2]; bola.position.set(vb[0], vb[1] + 0.28, vb[2]);
        if (chute.gol && !chute.feito && Math.abs(vb[2]) > 52.6) { chute.feito = true; this.gols++; festa = 5.6; motor.c.cor_festejar(nc, vb[0], 1.5, vb[2] - Math.sign(vb[2]) * 2, 15); this.aoMarcar?.(this.gols); }
        const perto = time.reduce((m2, p, i) => (Math.hypot(p.cx - b.x, p.cz - b.z) < Math.hypot(time[m2].cx - b.x, time[m2].cz - b.z) ? i : m2), 0), livre = Math.hypot(time[perto].cx - b.x, time[perto].cz - b.z);
        if (chute.feito ? chute.t > 3.4 : chute.t > 0.5 && ((livre < 1.6 && vb[1] < 2) || chute.t > 6)) { chute = null; jogada.de = jogada.para = perto; if (time[perto].gol || livre > 1.6) { time[perto].cx = b.x; time[perto].cz = b.z; } passar(); }
      }
      if (festa > 0) { festa -= dt; motor.c.cor_confetar(nc, Math.min(dt, 0.05), 0.1); dc.needsUpdate = true; } conf.visible = festa > 0;
      if (!chute) { jogada.t += dt / jogada.dur; if (jogada.t >= 1.25) passar(); }
      const k = Math.min(1, jogada.t), s = 1 - (1 - k) ** 2, o = time[jogada.de], d = time[jogada.para];
      if (!chute) { b.x = o.cx + (d.cx - o.cx) * s; b.z = o.cz + (d.cz - o.cz) * s; bola.position.set(b.x + 0.7, 0.5 + Math.sin(Math.PI * k) * 2.6, b.z); }
      time.forEach((p, i) => { // cada um guarda a posição, mas é puxado pela bola
        const dx = b.x - p.x, dz = b.z - p.z, dist = Math.hypot(dx, dz), puxa = p.gol ? 0.05 : chute && !chute.gol ? 0.25 + 0.75 * Math.exp(-dist / 9) : 0.2 + 0.5 * Math.exp(-dist / 12);
        const ax = p.x + dx * puxa + Math.sin(t * p.w + p.a) * 1.8, az = p.z + dz * puxa * (p.gol ? 0.3 : 1) + Math.cos(t * p.w * 1.2 + p.a) * 1.8, v2 = 1 - Math.exp(-dt * (chute ? 2.6 : 1.7));
        p.cx += (ax - p.cx) * v2; p.cz += (az - p.cz) * v2;
        m.makeTranslation(p.cx, 0, p.cz); jog.setMatrixAt(i, m); m.makeTranslation(p.cx + 0.3, 0.09, p.cz + 0.2); pes.setMatrixAt(i, m);
      });
      jog.instanceMatrix.needsUpdate = pes.instanceMatrix.needsUpdate = true;
    },
  };
}
