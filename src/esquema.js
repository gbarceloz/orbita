// O desenho técnico em movimento: fundo escuro, linhas-guia, chão quadriculado, tracosM brancos e as peças acesas em azul.
// As peças azuis são filmadas em separado (direção, profundidade e identidade de cada ponto) e o contorno sai dessas informações.
import * as THREE from 'three';
import { GLSL_POSE } from './pecas.js';

const aditivo = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const acaso = (() => { let s = 4711; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

export function criarEsquema(render, { geo, linhas }, uni, leve) {
  const gl = render.getContext(), da = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  if (!da || !linhas) return null;
  const alvo = new THREE.WebGLRenderTarget(4, 4, { count: 3, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: leve ? 0 : 4, resolveDepthBuffer: false });
  alvo.textures[1].type = alvo.textures[2].type = THREE.UnsignedByteType;
  const U = { ...uni, uLonge: { value: 0.09 }, uEsc: { value: 1 }, g0: { value: alvo.textures[0] }, g1: { value: alvo.textures[1] }, g2: { value: alvo.textures[2] }, uPx: { value: new THREE.Vector2() }, uGross: { value: 1 }, uForca: { value: 0 }, uFoco: { value: -1 }, uVitrine: { value: 0 }, uPpm: { value: 20 }, uChega: { value: -9 }, uDes: { value: 0 }, uTracos: { value: 0 }, uFundo: { value: 0 }, uGrade: { value: 0 }, uGuias: { value: 0 }, uRisco: { value: 0 }, uAsp: { value: 1 } };

  // ---------- 1. as peças acesas, em dados
  const mDados = new THREE.ShaderMaterial({ uniforms: U, glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    vertexShader: /* glsl */`in vec4 jeito; uniform float uFoco,uVitrine; out vec3 vN,vV,vO; out vec4 vE; out float vL; flat out int vM; flat out float vId; ${GLSL_POSE}
void main(){ vec3 p=position,n=normal; vec4 e; pose(jeito.x,p,n,e); vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalMatrix*n; vV=mv.xyz; vO=position; vE=e; vL=jeito.z/255.; vM=int(jeito.y+.5); vId=jeito.x;
  if(uFoco>=0.&&abs(e.w-uFoco)>.5) vE.x*=.24; vE.x*=mix(1.,.6,uVitrine*(1.-smoothstep(0.,4.,e.z))); gl_Position=projectionMatrix*mv; if(e.x<.002) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp float; layout(location=0) out vec4 a0; layout(location=1) out vec4 a1; layout(location=2) out vec4 a2; const float TOM[8]=float[8](1.,.62,.8,.2,1.25,.42,.7,1.1); const float LUS[8]=float[8](.35,.4,.8,1.,.9,.7,.5,.5); uniform float uVar,uLonge,uEsc; in vec3 vN,vV,vO; in vec4 vE; in float vL; flat in int vM; flat in float vId;
void main(){ if(vO.z>uVar) discard; vec3 n=normalize(vN); if(dot(n,vV)>0.) n=-n; float d=0.;
  if(vM==5){ vec2 g=vO.xz/vec2(.7,.52),w=fwidth(g),l=abs(fract(g)-.5); vec2 q=smoothstep(.5-w*1.3-.02,.5-w*.2,l); d=max(q.x,q.y)*(1.-smoothstep(.2,.6,max(w.x,w.y)))*.8+.12*fract(sin(dot(floor(g+.5),vec2(12.9,78.2)))*43758.5); }
  else if(vM==7){ float g=vO.z/.39,w=fwidth(g); d=smoothstep(.5-w*1.3,.5,abs(fract(g)-.5))*(1.-smoothstep(.2,.6,w))*.5; }
  else if(vM==2||vM==4) d=.3; else if(vM==3) d=.9;
  a0=vec4(n.xy,(-vV.z-uLonge)/uEsc,1.); a1=vec4(vE.x,vE.y,d,fract(vId*.381966)); a2=vec4(vL,TOM[vM]*.7,LUS[vM],1.); }` });
  const malha = new THREE.Mesh(geo, mDados), cena = new THREE.Scene(); malha.frustumCulled = false; malha.matrixAutoUpdate = malha.matrixWorldAutoUpdate = cena.matrixWorldAutoUpdate = false; cena.add(malha);

  // ---------- 2. a revelação: preenchimento azul, contorno branco e halo
  const quad = new THREE.PlaneGeometry(2, 2), tela = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
  const azul = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: tela,
    fragmentShader: /* glsl */`uniform sampler2D g0,g1,g2; uniform vec2 uPx; uniform float uGross,uForca,uT,uPpm,uLonge,uEsc; varying vec2 v;
float lap(vec4 c,vec4 a,vec4 b){ return abs(a.z*a.w+b.z*b.w-2.*c.z)*step(.99,a.w)*step(.99,b.w); }
void main(){
  vec4 c=texture2D(g0,v); vec4 k=texture2D(g1,v); vec2 e=uPx*uGross;
  vec4 l=texture2D(g0,v-vec2(e.x,0.)),r=texture2D(g0,v+vec2(e.x,0.)),b=texture2D(g0,v-vec2(0.,e.y)),t=texture2D(g0,v+vec2(0.,e.y));
  // halo: quanta peça acesa há em volta deste ponto
  float halo=0.,perto=0.; for(int i=0;i<${leve ? 8 : 14};i++){ float a=float(i)*2.399963,q=sqrt((float(i)+.5)/${leve ? '8.' : '14.'}); vec2 o=vec2(cos(a),sin(a))*q; vec2 p=v+o*uPx*uGross*13.; halo+=texture2D(g0,p).w*texture2D(g1,p).x; perto+=texture2D(g0,v+o*uPx*uGross*4.5).w*texture2D(g1,v+o*uPx*uGross*4.5).x; }
  halo/=${leve ? '8.' : '14.'}; perto/=${leve ? '8.' : '14.'};
  float cob=c.w; if(cob<.004&&halo<.004) discard;
  float lit=k.x,cla=k.y; vec2 n=c.xy/max(cob,.01); float nz=sqrt(max(0.,1.-dot(n,n)));
  // contornos: fim da peça, troca de peça, degrau de profundidade e quina
  float fora=clamp((1.-min(min(l.w,r.w),min(b.w,t.w)))*1.2,0.,1.)*step(.3,cob);
  vec4 kl=texture2D(g1,v-vec2(e.x,0.)),kr=texture2D(g1,v+vec2(e.x,0.)),kb=texture2D(g1,v-vec2(0.,e.y)),kt=texture2D(g1,v+vec2(0.,e.y));
  float troca=smoothstep(.02,.06,max(abs(kl.a-kr.a),abs(kb.a-kt.a)));
  float degrau=smoothstep(.18,.7,max(lap(c,l,r),lap(c,b,t)));
  float quina=smoothstep(.22,.95,length(l.xy-r.xy)+length(b.xy-t.xy));
  float ppm=uPpm/max(c.z+uLonge/uEsc,1.), det=smoothstep(3.,13.,ppm); // pixels por metro neste ponto: de longe, as linhas finas não se amontoam em branco
  float forte=max(fora*mix(.8,1.,det),max(troca*.75,degrau*.85)*mix(.42,1.,det)), fino=max(quina*.62,k.z*.34)*mix(.5,1.,det);
  float fres=pow(1.-nz,1.7), luz=.5+.5*dot(vec3(n,nz),normalize(vec3(-.35,.75,.55)));
  vec3 m=texture2D(g2,v).xyz/max(cob,.01); float ao=m.x*m.x*.75+m.x*.25; vec3 N3=vec3(n,nz); // sombra das frestas e tom de cada material, medidos no modelo
  float refl=pow(max(0.,dot(N3,normalize(vec3(-.42,.62,1.35)))),26.)*m.z, rasa=pow(max(0.,dot(N3,normalize(vec3(.75,-.2,.5)))),5.);
  vec3 cheio=(mix(vec3(.002,.010,.040),vec3(.014,.085,.34),luz*luz)*m.y*1.8+vec3(.01,.09,.32)*rasa*.35)*mix(.12,1.,ao)+vec3(.02,.15,.52)*fres*.6*mix(.35,1.,ao)+vec3(.22,.50,1.)*refl*.55*ao;
  vec3 cor=cheio*(1.+cla*2.2)+vec3(.13,.40,1.)*fino*(1.+cla)+vec3(.80,.92,1.)*forte*(1.05+cla*.9)+vec3(.2,.45,1.)*cla*.12;
  cor=mix(vec3(.05,.10,.20)*(.35+fres)+vec3(.35,.5,.75)*forte*.55+vec3(.08,.2,.45)*fino,cor*mix(.42,1.,smoothstep(.62,.95,lit)),smoothstep(.2,.55,lit)); // o que não está na vitrine recua
  vec3 brilho=vec3(.05,.24,.95)*(halo*halo*.42+perto*.28)*(1.-cob)*mix(.5,1.,det);
  float aa=cob*mix(.5,.95,smoothstep(.2,.55,lit))*min(1.,lit*4.);
  gl_FragColor=vec4((cor*min(1.,lit*4.)*cob+brilho)*uForca,aa*uForca); }` }));
  azul.frustumCulled = false; azul.renderOrder = 12;

  // ---------- 3. os tracosM brancos
  // mistura pelo máximo: onde muitos traços se cruzam, o branco não estoura
  const mTraco = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */`attribute vec4 fora; attribute vec3 traco; attribute float peca; uniform float uFoco,uChega; varying vec3 vT; varying float vA,vZ0; varying vec2 vP; uniform float uLonge,uEsc; ${GLSL_POSE}
void main(){ vec3 p=position,n=fora.xyz; vec4 e; pose(peca,p,n,e); if(e.x>=0.){ p=position; n=fora.xyz; } vec4 mv=modelViewMatrix*vec4(p,1.); vec3 N=normalize(normalMatrix*n); float frente=dot(N,-normalize(mv.xyz));
  vT=traco; vZ0=position.z; vA=(e.x<0.?-e.x:1.-smoothstep(0.,.6,e.x))*mix(.18,1.,smoothstep(-.12,.2,frente)); if(e.x>=0.) vA*=mix(1.,.2,smoothstep(1.,7.,e.w-uChega)); if(uFoco>=0.) vA*=.35; vP=vec2((-mv.z-uLonge)/uEsc,e.x); gl_Position=projectionMatrix*mv; if(vA<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`uniform sampler2D g0; uniform vec2 uPx; uniform float uDes,uTracos,uVar,uT; varying vec3 vT; varying float vA,vZ0; varying vec2 vP;
void main(){ if(vZ0>uVar&&vP.y>=0.) discard; float k=vP.y<0.?1.:clamp((uDes*1.55-vT.z*.55),0.,1.); float ponta=k*vT.y-vT.x; if(ponta<0.) discard; // o traço cresce ao longo da linha
  vec4 g=texture2D(g0,gl_FragCoord.xy*uPx); if(g.w>.5&&g.z<vP.x-.35) discard;
  float traco=mix(1.,step(fract(vT.x*2.6),.66),step(1.2,vT.y)*.8); float cabeca=exp(-ponta*1.6)*(1.-step(.999,k));
  gl_FragColor=vec4((vec3(.60,.68,.80)*traco*.78+vec3(.7,.88,1.)*cabeca*1.2)*vA*uTracos,1.); }` });
  const tracosM = new THREE.LineSegments(linhas, mTraco); tracosM.frustumCulled = false; tracosM.renderOrder = 11;

  // ---------- 4. fundo, chão e linhas-guia
  const fundo = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=position.xy; vec4 z=projectionMatrix*vec4(0.,0.,-.3,1.); gl_Position=vec4(position.xy,z.z/z.w,1.); }',
    fragmentShader: 'uniform float uFundo,uAsp; varying vec2 v; void main(){ float d=length((v-vec2(.22,.05))*vec2(uAsp*.62,1.)); gl_FragColor=vec4(mix(vec3(.045,.052,.074),vec3(.008,.010,.018),smoothstep(.1,1.25,d)),uFundo); }' }));
  fundo.frustumCulled = false; fundo.renderOrder = 8;
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: U, ...aditivo, depthTest: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 m; void main(){ m=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D g0; uniform vec2 uPx; uniform float uGrade,uT; varying vec2 m;
float g(vec2 p,float esp){ vec2 w=fwidth(p),l=abs(fract(p-.5)-.5); vec2 q=1.-smoothstep(vec2(0.),w*esp,l); q*=1.-smoothstep(.25,.8,w); return max(q.x,q.y); }
void main(){ float r=length(m); float abre=smoothstep(0.,60.,uGrade*420.-r); float a=(g(m/6.,1.2)*.085+g(m/30.,1.7)*.17)*exp(-r*r/36000.)*abre; float onda=exp(-pow((r-fract(uT*.09)*320.)/14.,2.))*(1.-fract(uT*.09)); a*=1.+onda*2.4;
  float cob=texture2D(g0,gl_FragCoord.xy*uPx).w; gl_FragColor=vec4(vec3(.62,.72,.95)*a*(1.-cob*.9)*min(1.,uGrade*4.),1.); }` }));
  chao.position.y = -24; chao.frustumCulled = false; chao.renderOrder = 9;

  const pg = [], tg = [], por = (a, b, ini, f) => { pg.push(...a, ...b); tg.push(0, ini, f, 1, ini, f); };
  const XS = [-45, -37.6, -24.5, -12, -4.2, 4.3, 11.6], ZS = [-54, -37, -20, -6.7, 6.7, 20, 37, 54];
  for (const y of [-2.2, 2.2, 5]) { for (const x of XS) if (acaso() > 0.35) por([x, y, -170], [x, y, 170], acaso(), 0.3 + acaso() * 0.7); for (const z of ZS) if (acaso() > 0.45) por([-170, y, z], [170, y, z], acaso(), 0.3 + acaso() * 0.7); }
  for (const x of [-37.6, -24.5, -12, 0, 11.6]) for (const z of [-2.2, 2.2]) por([x, -120, z], [x, 140, z], acaso(), 0.4 + acaso() * 0.6);
  for (const R of [18, 46, 74]) for (let i = 0; i < 120; i++) { const a = (i / 120) * 6.2832, b = ((i + 1) / 120) * 6.2832; pg.push(R * Math.cos(a) - 12, 0, R * Math.sin(a), R * Math.cos(b) - 12, 0, R * Math.sin(b)); tg.push(i / 120, 0.2, 0.55, (i + 1) / 120, 0.2, 0.55); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pg, 3)); gg.setAttribute('t', new THREE.Float32BufferAttribute(tg, 3));
  const guias = new THREE.LineSegments(gg, new THREE.ShaderMaterial({ uniforms: U, ...aditivo, depthTest: false, vertexShader: 'attribute vec3 t; varying vec3 v; void main(){ v=t; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uGuias; varying vec3 v; void main(){ float k=clamp(uGuias*2.2-v.y,0.,1.); k=k*k*(3.-2.*k); if(v.x>k) discard; float some=1.-smoothstep(.72,1.,uGuias); float cab=exp(-(k-v.x)*26.)*(1.-step(.999,k)); float bordas=smoothstep(0.,.22,v.x)*smoothstep(1.,.78,v.x); gl_FragColor=vec4((vec3(.55,.62,.75)*.30*v.z*bordas+vec3(.6,.8,1.)*cab)*some,1.); }' }));
  guias.frustumCulled = false; guias.renderOrder = 10;

  // ---------- 5. riscos do foguete subindo
  const pr = [], tr = []; for (let i = 0; i < 70; i++) { const a = acaso() * 6.2832, R = 7 + acaso() ** 0.6 * 46, l = 12 + acaso() * 34, s = acaso(), az = acaso() > 0.7 ? 1 : 0; pr.push(0, R * Math.cos(a), R * Math.sin(a), 0, R * Math.cos(a), R * Math.sin(a)); tr.push(0, l, s, az, 1, l, s, az); }
  const gr = new THREE.BufferGeometry(); gr.setAttribute('position', new THREE.Float32BufferAttribute(pr, 3)); gr.setAttribute('t', new THREE.Float32BufferAttribute(tr, 4));
  const riscos = new THREE.LineSegments(gr, new THREE.ShaderMaterial({ uniforms: U, ...aditivo, depthTest: false, vertexShader: 'attribute vec4 t; uniform float uT; varying vec2 v; void main(){ float f=fract(t.z-uT*(.55+t.z*.5)); vec3 p=position; p.x=mix(-110.,110.,f)-18.+t.x*t.y; v=vec2(t.x,t.w)*1.; v.x*=smoothstep(0.,.12,f)*smoothstep(1.,.8,f); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform float uRisco; varying vec2 v; void main(){ gl_FragColor=vec4(mix(vec3(.62,.66,.74),vec3(.16,.55,.95),v.y)*v.x*uRisco*.8,1.); }' }));
  riscos.frustumCulled = false; riscos.renderOrder = 10;

  const grupo = new THREE.Group(); grupo.add(chao, guias, riscos, tracosM);
  const cor0 = new THREE.Color();
  return {
    U, grupo, telas: [fundo, azul],
    medir(l, a, pr2) { if (alvo.width !== l || alvo.height !== a) alvo.setSize(l, a); U.uPx.value.set(1 / l, 1 / a); U.uGross.value = Math.max(1, pr2 * 0.8); },
    /** Filma as peças acesas. Chamar antes da cena principal. */
    filmar(raiz, cam, escala, longe) {
      fundo.visible = U.uFundo.value > 0.003; chao.visible = U.uGrade.value > 0.003; guias.visible = U.uGuias.value > 0.003 && U.uGuias.value < 0.999; riscos.visible = U.uRisco.value > 0.003; tracosM.visible = U.uTracos.value > 0.003; azul.visible = U.uForca.value > 0.003;
      if (!azul.visible && !tracosM.visible) return;
      raiz.updateWorldMatrix(true, false); malha.matrixWorld.copy(raiz.matrixWorld); U.uEsc.value = escala; U.uPpm.value = alvo.height / (2 * Math.tan((cam.fov * Math.PI) / 360)); U.uLonge.value = longe;
      render.getClearColor(cor0); const al = render.getClearAlpha(), au = render.shadowMap.autoUpdate, nu = render.shadowMap.needsUpdate; render.setClearColor(0, 0); render.shadowMap.needsUpdate = false;
      malha.visible = azul.visible; render.setRenderTarget(alvo); render.render(cena, cam); render.setRenderTarget(null); render.setClearColor(cor0, al); render.shadowMap.autoUpdate = au; render.shadowMap.needsUpdate = nu;
    },
  };
}
