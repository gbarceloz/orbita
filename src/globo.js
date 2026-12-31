// Globo 3D no referencial da Terra: ela fica parada e o céu gira em volta.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { sgp4, gstime, jday, sunPos } from 'satellite.js';
import { criarSatrec, raioDeVisao, RAIO_TERRA } from './passagens.js';
import { motor, registrar } from './motor.js';

const R = RAIO_TERRA;
const MU = 398600.4418 / R ** 3; // raios da Terra³/s²
const MAX = 16000;
export const TIPOS = ['estacao', 'ciencia', 'terra', 'geo', 'internet'];
export const CORES = { estacao: '#fff4df', ciencia: '#ff9fb4', terra: '#7fe0cf', geo: '#ffcf70', internet: '#9db1ff' };

/** km no referencial inercial → unidades da cena (raios da Terra, Y para o norte) */
const paraCena = (p, v = new THREE.Vector3()) => v.set(p.x / R, p.z / R, -p.y / R);
export const deLatLon = (lat, lon, r = 1) => {
  const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(a) * Math.cos(o), r * Math.sin(a), -r * Math.cos(a) * Math.sin(o));
};
const EIXO = new THREE.Vector3(0, 1, 0);
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let modelo; // o GLB do Blender é baixado uma vez e usado no globo e na seção da Estação
export function carregarEstacao() {
  modelo ??= new GLTFLoader().loadAsync('./models/estacao.glb').then((g) => g.scene.getObjectByName('HERO_iss'));
  return modelo.then((m) => m.clone(true));
}

const terraVert = /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const terraFrag = /* glsl */`
uniform sampler2D dia, noite, rel; uniform vec3 sol; uniform float uEscuro, uGiro, uPerto, uRelogio; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
float sorte(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
#ifdef DETALHE
float s3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(s3(i),s3(i+vec3(1,0,0)),f.x),mix(s3(i+vec3(0,1,0)),s3(i+vec3(1,1,0)),f.x),f.y),mix(mix(s3(i+vec3(0,0,1)),s3(i+vec3(1,0,1)),f.x),mix(s3(i+vec3(0,1,1)),s3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return n3(p)*.5+n3(p*2.03+7.)*.27+n3(p*4.1+3.)*.15+n3(p*8.3)*.08; }
#endif
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  float s=dot(N,sol);
  vec3 leste=normalize(vec3(N.z,0.,-N.x)+1e-5), norte=cross(N,leste);
  vec3 r=texture2D(rel,vUv).rgb;
  vec2 uvN=vUv+vec2(uGiro,0.);
  float bruta=texture2D(rel,uvN).b, fino=0., cintila=1., onda=0.;
#ifdef DETALHE
  // de perto, o mapa sozinho fica borrado: entra detalhe calculado, que some com a distância
  float pixel=length(fwidth(vP)), det=smoothstep(.0045,.0006,pixel);
  if(det>.01){
    vec3 q=vP*170.+vec3(uGiro*600.,0.,0.); fino=fbm(q)-.5; float mini=fbm(q*5.)-.5;
    bruta+=(fino*.42+mini*.2)*det*smoothstep(.06,.4,bruta)*(1.-smoothstep(.75,1.,bruta)*.6);
    float l=n3(vP*1500.)*n3(vP*2700.+5.); cintila=mix(1.,.35+l*l*9.,det*.8);
    onda=(n3(vP*900.+uRelogio*.12)-.5)*det;
  }
#endif
  float nuvem=smoothstep(.22,1.,bruta);
  vec2 ds=vec2(dot(sol,leste),dot(sol,norte))*vec2(.0011,.0022);
  float sombra=smoothstep(.22,1.,texture2D(rel,uvN+ds).b);                                  // sombra das nuvens no chão
  float mar=(1.-smoothstep(.0,.35,r.g))*(1.-nuvem);
  vec3 chao=texture2D(dia,vUv).rgb;
  chao*=1.-sombra*.45*(1.-nuvem);
  chao*=1.+fino*.5*(1.-mar)*r.g;
  float relevo=(texture2D(rel,vUv+ds*.35).r-r.r)*r.g;
  chao*=clamp(1.-relevo*7.,.35,1.7);
  chao=mix(chao,vec3(1.),nuvem*.92);
  float luz=smoothstep(-.08,.9,s);
  vec3 cor=chao*(luz*1.75)*mix(vec3(1.,.6,.36),vec3(1.),smoothstep(.0,.35,s));
  vec3 H=normalize(sol+V+(leste+norte)*onda*.09);
  cor+=vec3(1.,.82,.62)*mar*(pow(max(dot(N,H),0.),60.)*.26+pow(max(dot(N,H),0.),500.)*.7)*smoothstep(-.02,.1,s);
  float n=1.-smoothstep(-.16,.06,s);
  cor+=(chao*vec3(.055,.075,.17)+vec3(.004,.007,.024))*n;                                   // luar fraco para ler os continentes
  vec3 cid=texture2D(noite,vUv).rgb;
  cor+=pow(cid,vec3(1.3))*vec3(1.6,1.12,.7)*cintila*n*(1.-nuvem*.65)*(1.7+uPerto*1.6);
  cor+=pow(texture2D(noite,vUv,3.5).rgb,vec3(1.4))*vec3(1.,.55,.25)*n*(.5+uPerto*.6);        // brilho difuso das cidades
  // tempestades: alguns blocos de nuvem piscam por dentro
  vec2 cel=floor(uvN*vec2(110.,55.)), den=fract(uvN*vec2(110.,55.))-.5; float tempo=uRelogio*1.7+sorte(cel)*50.;
  float raio=step(.965,sorte(cel+floor(tempo)))*step(.55,sorte(cel*1.7+3.)); float pisca=exp(-fract(tempo)*7.)*(.55+.45*sin(fract(tempo)*70.));
  cor+=vec3(.62,.72,1.)*raio*max(pisca,0.)*exp(-dot(den,den)*15.)*(.25+nuvem*2.6)*step(.05,nuvem+.02)*n*uPerto;
  float borda=pow(1.-max(dot(N,V),0.),3.2);
  vec3 ar=mix(vec3(.1,.14,.4),mix(vec3(1.,.5,.26),vec3(.42,.62,1.),smoothstep(-.02,.35,s)),smoothstep(-.3,.05,s));
  cor=mix(cor,ar,borda*mix(.28,.8,smoothstep(-.25,.2,s)));
  cor*=1.-uEscuro;
  gl_FragColor=vec4(cor,1.);
  #include <colorspace_fragment>
}`;
// A atmosfera é calculada pelo ponto em que o olhar passa mais perto da Terra: fica fina e certa em qualquer distância.
const arFrag = /* glsl */`
uniform vec3 sol; uniform float uAzul; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 d=normalize(vP-cameraPosition);
  float t=max(-dot(cameraPosition,d),0.); vec3 p=cameraPosition+d*t; float b=length(p);
  float h=max(b-1.,0.);
  float s=dot(p/b,sol), mira=max(dot(d,sol),0.);
  float dia=smoothstep(-.34,.12,s);
  float dens=exp(-h/.0085)*.95+exp(-h/.028)*.34;
  dens*=smoothstep(.135,.05,h);
  vec3 alto=mix(vec3(.16,.26,.85),vec3(.36,.62,1.),smoothstep(-.1,.4,s));
  vec3 baixo=mix(vec3(1.,.34,.12),vec3(.72,.86,1.),smoothstep(-.02,.4,s));
  vec3 meio=mix(vec3(1.,.66,.36),alto,smoothstep(.004,.022,h));
  vec3 c=mix(mix(baixo,meio,smoothstep(.0,.009,h)),alto,smoothstep(.012,.036,h));
  float perto=pow(mira,60.)*1.6+pow(mira,9.)*.5;
  float a=dens*(dia*(.75+perto*1.5)*(1.-uAzul*.75)+.10+uAzul*.75);
  c=mix(c,vec3(.25,.42,1.),uAzul*(1.-dia*.6));
  c+=vec3(1.,.8,.55)*pow(mira,420.)*dia*1.2;
  gl_FragColor=vec4(c*min(a,1.6),1.);
  #include <colorspace_fragment>
  gl_FragColor=min(gl_FragColor,1.); // acima de 1, a mistura "1 - cor" ficaria negativa e tiraria o vermelho do Sol
}`;
const satVert = /* glsl */`
attribute vec3 vel; attribute float t0; attribute float tipo;
uniform float uT, uPx, uOnda, uTam; uniform vec3 uSol, uFoco; uniform float uLiga[5]; uniform vec3 uCor[5];
varying vec4 vC;
void main(){
  float dt=uT-t0; vec3 p=position; float r=length(p);
  vec3 a=-${MU.toExponential(6)}*p/(r*r*r);
  p+=vel*dt+.5*a*dt*dt;
  int k=int(tipo+.5); float on=0.; vec3 c=vec3(1.);
  for(int i=0;i<5;i++) if(i==k){ on=uLiga[i]; c=uCor[i]; }
  float d=dot(p,uSol); float lado=length(p-d*uSol);
  float luz=(d<0.&&lado<1.)?.42:1.;
  // onda: os satélites acendem a partir da cidade da pessoa
  float ang=acos(clamp(dot(p/r,uFoco),-1.,1.))/3.14159;
  float frente=uOnda*1.25-ang; float acende=smoothstep(0.,.05,frente); float crista=exp(-frente*frente*260.)*step(.001,uOnda)*step(uOnda,.999);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  float base=(k==4?1.45:2.9)*uTam*(1.+crista*1.8);
  gl_PointSize=clamp(base*uPx*3.4/-mv.z,1.15*uPx,base*1.7*uPx);
  vC=vec4(mix(c,vec3(1.,.93,.82),crista),min(1.,luz*(k==4?.66:.95)*on*acende+crista*on));
  if(on<.01||r<.5||acende<.01) gl_Position=vec4(2.,2.,2.,1.);
}`;
const satFrag = /* glsl */`
varying vec4 vC;
void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vC.rgb,vC.a*smoothstep(.5,.25,d));
#include <colorspace_fragment>
}`;
const rastroVert = /* glsl */`
attribute vec3 position0; attribute vec3 vel; attribute float t0; attribute float tipo; attribute float ponta;
uniform float uT, uOnda, uRastro; uniform vec3 uFoco; uniform float uLiga[5]; uniform vec3 uCor[5];
varying vec4 vC;
void main(){
  float dt=uT-t0-ponta*uRastro; vec3 p=position0; float r=length(p);
  vec3 a=-${MU.toExponential(6)}*p/(r*r*r); p+=vel*dt+.5*a*dt*dt;
  int k=int(tipo+.5); float on=0.; vec3 c=vec3(1.); for(int i=0;i<5;i++) if(i==k){ on=uLiga[i]; c=uCor[i]; }
  float ang=acos(clamp(dot(p/r,uFoco),-1.,1.))/3.14159;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  vC=vec4(c,(1.-ponta)*.55*on*smoothstep(0.,.05,uOnda*1.25-ang));
  if(vC.a<.004&&ponta<.5||r<.5||on<.03) gl_Position=vec4(2.,2.,2.,1.);
}`;
const rastroFrag = 'varying vec4 vC; void main(){ gl_FragColor=vC;\n#include <colorspace_fragment>\n}';
// Os continentes desenhados em pontos de luz.
const ptVert = /* glsl */`
uniform sampler2D rel; uniform float uPontos, uPx, uRelogio, uAlt; uniform vec3 uFoco, sol; attribute vec2 onde; varying float vA; varying vec3 vCor;
void main(){
  vec3 r=textureLod(rel,onde,1.).rgb; float terra=step(.5,r.g);
  float ang=acos(clamp(dot(position,uFoco),-1.,1.));
  float pulso=exp(-pow(fract(ang*.55-uRelogio*.16)-.5,2.)*90.)*exp(-ang*1.1);
  vec4 w=modelMatrix*vec4(position*(1.002+r.r*.02+pulso*.012),1.); vec4 mv=viewMatrix*w;
  gl_Position=projectionMatrix*mv;
  vec3 V=normalize(cameraPosition-w.xyz); float f=dot(normalize(position),V);
  float s=dot(normalize(position),sol);
  gl_PointSize=clamp(uAlt*.0118*uPx/-mv.z*(1.+pulso*1.4),1.,7.*uPx);
  vCor=mix(vec3(.42,.52,1.),vec3(1.,.86,.7),max(smoothstep(-.1,.5,s)*.8,pulso));
  vA=terra*uPontos*smoothstep(.0,.35,f)*(.5+smoothstep(-.2,.5,s)*.4+pulso*1.6);
  if(vA<.01) gl_Position=vec4(2.,2.,2.,1.);
}`;
const ptFrag = /* glsl */`
varying float vA; varying vec3 vCor;
void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vCor,vA*smoothstep(.5,.32,d));
#include <colorspace_fragment>
}`;
const estVert = /* glsl */`
attribute vec2 brilho; uniform float uRelogio, uPx; varying float vB; varying float vT;
void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vB=brilho.x*(.75+.25*sin(uRelogio*(1.+brilho.y*2.)+brilho.y*40.)); vT=brilho.y; gl_PointSize=(1.+brilho.x*brilho.x*2.2)*uPx; }`;
const estFrag = /* glsl */`
varying float vB; varying float vT;
void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(mix(vec3(.72,.8,1.),vec3(1.,.9,.78),vT),vB*smoothstep(.5,.1,d));
#include <colorspace_fragment>
}`;

export class Globo {
  constructor(caixa, { relogio, aoEscolher, aoCarregar, leve }) {
    Object.assign(this, { caixa, relogio, aoEscolher, aoCarregar, leve });
    this.sats = [];
    this.fila = [];
    this.ligados = { estacao: 1, ciencia: 1, terra: 1, geo: 1, internet: 1 };
    this.vivo = false; // só no capítulo "ao vivo" a pessoa controla a câmera
    this.seguir = false;
    this.cursor = 0;
    this.base = Date.now();

    const r = this.render = new THREE.WebGLRenderer({ antialias: true /* nos aparelhos leves; nos outros o acabamento tem o seu */, alpha: false, stencil: true, powerPreference: 'high-performance' });
    r.setClearColor('#03040b', 1);
    r.toneMapping = THREE.ACESFilmicToneMapping; // só vale para a Estação; os outros materiais são próprios
    r.toneMappingExposure = 1.05;
    caixa.prepend(r.domElement);
    this.cena = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.004, 140);   // a que filma: quem manda é o palco
    this.livre = new THREE.PerspectiveCamera(38, 1, 0.05, 60);   // a que a pessoa gira no capítulo ao vivo
    this.livre.position.copy(deLatLon(-10, -45, 3.6));
    this.cena.add(this.cam);
    const c = this.ctrl = new OrbitControls(this.livre, r.domElement);
    Object.assign(c, { enablePan: false, enableZoom: true, enableDamping: true, dampingFactor: 0.07, rotateSpeed: 0.45, minDistance: 1.5, maxDistance: 14, enabled: false });
    // a roda do mouse rola a página; o zoom fica nos botões e na pinça
    r.domElement.addEventListener('wheel', (e) => e.stopImmediatePropagation(), { capture: true });
    r.domElement.style.touchAction = 'pan-y';
    c.addEventListener('start', () => { this.voo = null; });

    this.sol = new THREE.Vector3(1, 0, 0);
    this.luz = new THREE.DirectionalLight('#fff0dc', 3.4);
    this.cena.add(this.luz, this.ceuLuz = new THREE.HemisphereLight('#8fa2ff', '#3a2a40', 0.55));
    this.eci = new THREE.Group();
    this.cena.add(this.eci);
    this.montarTerra();
    this.montarSatelites();
    this.montarMarcas();

    this.ouvirPonteiro();
  }

  montarTerra() {
    const max = Math.min(this.leve ? 2048 : 4096, this.render.capabilities.maxTextureSize);
    this.texturas = [];
    const ler = (f, srgb) => {
      const t = new THREE.Texture();
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = this.leve ? 4 : 12;
      t.wrapS = THREE.RepeatWrapping;
      // decodificar fora da linha principal evita travar a abertura
      this.texturas.push(fetch(`./textures/${f}`).then((r) => r.blob())
        .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(max < 4096 && { resizeWidth: max, resizeHeight: max / 2, resizeQuality: 'high' }) }))
        .then((img) => { t.image = img; t.flipY = false; t.needsUpdate = true; this.render.initTexture(t); this.aoCarregar?.(); }));
      return t;
    };
    const rel = { value: ler('relevo-oceano-nuvens.jpg') };
    const sol = { value: this.sol };
    this.uTerra = { dia: { value: ler('dia.jpg', true) }, noite: { value: ler('noite.jpg', true) }, rel, sol, uEscuro: { value: 0 }, uGiro: { value: 0 }, uPerto: { value: 0 }, uRelogio: { value: 0 } };
    this.uAr = { sol, uAzul: { value: 0 } };
    const geo = new THREE.SphereGeometry(1, this.leve ? 160 : 288, this.leve ? 80 : 144);
    this.terra = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: terraVert, fragmentShader: terraFrag, uniforms: this.uTerra, defines: this.leve ? {} : { DETALHE: 1 } }));
    const ar = new THREE.Mesh(new THREE.SphereGeometry(1.15, 96, 48), new THREE.ShaderMaterial({
      vertexShader: terraVert, fragmentShader: arFrag, uniforms: this.uAr,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
    }));
    this.cena.add(this.terra, ar);

    // continentes em pontos (espiral de Fibonacci)
    const np = this.leve ? 26000 : 52000, pp = new Float32Array(np * 3), on = new Float32Array(np * 2), aureo = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < np; i++) {
      const y = 1 - (2 * (i + 0.5)) / np, q = Math.sqrt(1 - y * y), a = i * aureo, x = Math.cos(a) * q, z = Math.sin(a) * q;
      pp.set([x, y, z], i * 3);
      on.set([0.5 + Math.atan2(-z, x) / (2 * Math.PI), 0.5 + Math.asin(y) / Math.PI], i * 2);
    }
    const gp = new THREE.BufferGeometry();
    gp.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    gp.setAttribute('onde', new THREE.BufferAttribute(on, 2));
    this.foco = new THREE.Vector3(0, 1, 0);       // a cidade, no referencial da Terra
    this.focoEci = new THREE.Vector3(0, 1, 0);    // a mesma, no referencial das estrelas
    this.uPt = { rel, sol, uPontos: { value: 0 }, uPx: { value: 1 }, uAlt: { value: 900 }, uRelogio: { value: 0 }, uFoco: { value: this.foco } };
    this.pontos = new THREE.Points(gp, new THREE.ShaderMaterial({ vertexShader: ptVert, fragmentShader: ptFrag, uniforms: this.uPt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pontos.frustumCulled = false;
    this.cena.add(this.pontos);

    const n = 3200, p = new Float32Array(n * 3), k = new Float32Array(n * 2);
    let semente = 7;
    const acaso = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const z = acaso() * 2 - 1, a = acaso() * 6.2832, q = Math.sqrt(1 - z * z);
      p.set([70 * q * Math.cos(a), 70 * z, 70 * q * Math.sin(a)], i * 3);
      k.set([0.14 + acaso() ** 6 * 0.86, acaso()], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('brilho', new THREE.BufferAttribute(k, 2));
    this.uEst = { uRelogio: this.uPt.uRelogio, uPx: this.uPt.uPx };
    this.eci.add(new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: estVert, fragmentShader: estFrag, uniforms: this.uEst, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  }

  montarSatelites() {
    const g = this.geo = new THREE.InstancedBufferGeometry(), gl = this.geoRastro = new THREE.InstancedBufferGeometry();
    // pontos e rastros leem os mesmos dados, enviados uma vez só para a placa de vídeo
    const at = (n, k, v) => { const a = new THREE.InstancedBufferAttribute(v ?? new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); gl.setAttribute(n === 'position' ? 'position0' : n, a); return a.array; };
    // com o motor ligado, a página, o C++ e a placa de vídeo leem a mesma memória
    this.p = at('position', 3, motor.pos); this.v = at('vel', 3, motor.vel); this.t0 = at('t0', 1, motor.t0); this.tipo = at('tipo', 1, motor.tipo);
    this.altos = []; this.cAlto = 0;
    g.setDrawRange(0, 1); g.instanceCount = 0;
    gl.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); gl.setAttribute('ponta', new THREE.BufferAttribute(new Float32Array([0, 1]), 1)); gl.instanceCount = 0;
    this.uni = {
      uT: { value: 0 }, uPx: this.uPt.uPx, uSol: { value: new THREE.Vector3() },
      uLiga: { value: [1, 1, 1, 1, 1] }, uOnda: { value: 1 }, uTam: { value: 1 }, uRastro: { value: 0 }, uFoco: { value: this.focoEci }, uCor: { value: TIPOS.map((t) => new THREE.Color(CORES[t])) },
    };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: satVert, fragmentShader: satFrag, uniforms: this.uni, transparent: true, depthWrite: false }));
    m.frustumCulled = false;
    this.rastros = new THREE.LineSegments(gl, new THREE.ShaderMaterial({ vertexShader: rastroVert, fragmentShader: rastroFrag, uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.rastros.frustumCulled = false; this.rastros.visible = false;
    this.eci.add(m, this.rastros);
  }

  fio(cor, largura, opacidade = 1, tracos) {
    const m = new LineMaterial({ color: cor, linewidth: largura, transparent: true, opacity: opacidade, depthWrite: false, ...(tracos && { dashed: true, dashSize: tracos, gapSize: tracos }) });
    const l = new Line2(new LineGeometry(), m);
    l.frustumCulled = false; l.visible = false;
    return l;
  }

  montarMarcas() {
    this.orbita = this.fio('#ffb98a', 2, 0.9);
    this.orbitaSel = this.fio('#ffffff', 1.4, 0.75);
    this.eci.add(this.orbita, this.orbitaSel);
    this.circulo = this.fio('#ffb98a', 1.6, 0.95, 0.018);
    this.cena.add(this.circulo);
    this.pino = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffb98a' }));
    this.pino.visible = false;
    this.cena.add(this.pino);
    this.estacao = new THREE.Group();
    this.estacao.visible = false;
    this.cena.add(this.estacao);
    this.modelo = carregarEstacao().then((m) => { m.scale.setScalar(1 / 109); this.estacao.add(m); this.aoCarregar?.(); }).catch(() => this.aoCarregar?.());
    const rotulo = (cls) => { const e = document.createElement('span'); e.className = `rotulo ${cls}`; e.hidden = true; this.caixa.append(e); return e; };
    this.rotIss = rotulo('iss'); this.rotIss.innerHTML = '<i></i>Estação Espacial';
    this.rotCidade = rotulo('cidade');
    this.dica = rotulo('dica');
  }

  // ---------- dados
  definirIss(tle) {
    this.iss = criarSatrec(tle);
    this.orbitaDe = 0;
  }

  adicionar(itens, tipo) {
    const k = TIPOS.indexOf(tipo);
    for (const s of itens) this.fila.push({ ...s, tipo: k });
    
  }

  processarFila() {
    const t = this.relogio.agora();
    const fim = performance.now() + 5;
    while (this.fila.length && this.sats.length < MAX && performance.now() < fim) {
      const s = this.fila.shift();
      s.rec = criarSatrec(s);
      const i = this.sats.push(s) - 1;
      this.tipo[i] = s.tipo;
      if (motor.pronto && !registrar(i, s.rec, this.base)) this.altos.push(i);
      this.propagar(i, t);
    }
    this.geo.instanceCount = this.geoRastro.instanceCount = this.sats.length;
    for (const a of ['tipo', 'position', 'vel', 't0']) { this.geo.attributes[a].clearUpdateRanges(); this.geo.attributes[a].needsUpdate = true; }
    this.tudo = true;
  }

  estadoEci(rec, ms) {
    const r = sgp4(rec, (jday(new Date(ms)) - rec.jdsatepoch - (rec.jdsatepochF ?? 0)) * 1440);
    return r?.position && Number.isFinite(r.position.x) ? r : null;
  }

  propagar(i, ms) {
    const r = this.estadoEci(this.sats[i].rec, ms), j = i * 3;
    this.t0[i] = (ms - this.base) / 1000;
    if (!r) { this.p.fill(0, j, j + 3); this.v.fill(0, j, j + 3); return; }
    this.p[j] = r.position.x / R; this.p[j + 1] = r.position.z / R; this.p[j + 2] = -r.position.y / R;
    this.v[j] = r.velocity.x / R; this.v[j + 1] = r.velocity.z / R; this.v[j + 2] = -r.velocity.y / R;
  }

  enviar(de, n) { for (const [a, k] of [['position', 3], ['vel', 3], ['t0', 1]]) { const at = this.geo.attributes[a]; if (!this.tudo) at.addUpdateRange(de * k, n * k); at.needsUpdate = true; } }

  recalcular(ms) {
    const n = this.sats.length;
    if (n && motor.pronto) { // SGP4 em C++: um quarto do catálogo por quadro, tudo de uma vez quando o tempo corre
      const s = (ms - this.base) / 1000, rapido = Math.abs(this.relogio.vel) > 100 || Math.abs(ms - (this.ultimo ?? ms)) > 60_000;
      const lote = rapido ? n : Math.min(n, (Math.ceil(n / (this.leve ? 8 : 4)) + 1) & ~1), de = rapido || this.cursor >= n ? 0 : this.cursor, ate = Math.min(n, de + lote);
      motor.c.orb_calcular(de, ate, s / 60, s); this.enviar(de, ate - de); this.cursor = ate >= n ? 0 : ate;
      const m = this.altos.length; // órbitas altas mudam devagar: seguem no satellite.js, poucas por quadro
      for (let q = Math.min(m, rapido ? 60 : 6); q > 0; q--) { const i = this.altos[this.cAlto = (this.cAlto + 1) % m]; this.propagar(i, ms); this.enviar(i, 1); }
      this.tudo = false;
      motor.c.orb_agora(n, s);
    } else if (n) {
      const salto = Math.abs(ms - (this.ultimo ?? ms)) > 120_000;
      const lote = salto ? n : Math.min(n, Math.ceil(n / (Math.abs(this.relogio.vel) > 100 ? 20 : 90)));
      for (let q = 0; q < lote; q++) { this.propagar(this.cursor, ms); this.cursor = (this.cursor + 1) % n; }
      for (const a of ['position', 'vel', 't0']) this.geo.attributes[a].needsUpdate = true;
    }
    this.ultimo = ms;
  }

  tracarOrbita(linha, rec, ms) {
    const periodo = (2 * Math.PI) / rec.no; // minutos
    const pts = [], v = new THREE.Vector3();
    for (let i = 0; i <= 180; i++) {
      const e = this.estadoEci(rec, ms + (i / 180 - 0.5) * periodo * 60_000);
      if (e) { paraCena(e.position, v); pts.push(v.x, v.y, v.z); }
    }
    if (pts.length < 6) return;
    linha.geometry.dispose();
    linha.geometry = new LineGeometry();
    linha.geometry.setPositions(pts);
    linha.visible = true;
  }

  /** O ponto do chão embaixo da Estação, minuto a minuto, pelas próximas 24 horas. */
  trilhaDoDia(ms) {
    const pts = [];
    for (let i = 0; i <= 1440; i++) {
      const t = ms + i * 60_000, e = this.estadoEci(this.iss, t);
      if (e) pts.push(paraCena(e.position, new THREE.Vector3()).applyAxisAngle(EIXO, -gstime(new Date(t))));
    }
    return pts;
  }

  // ---------- comandos
  ligar(tipo, sim) { this.ligados[tipo] = sim ? 1 : 0; if (!sim) this.escolher(null); }

  definirCidade(c) {
    this.cidade = c;
    this.pino.position.copy(deLatLon(c.lat, c.lon, 1.004));
    this.foco.copy(this.pino.position).normalize();
    this.pino.visible = true;
    this.rotCidade.textContent = c.nome; this.rotCidade.larg = null;
    const ang = raioDeVisao(420), n = this.pino.position.clone().normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(n);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const w = n.clone().cross(u), pts = [];
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * 2 * Math.PI;
      const q = n.clone().multiplyScalar(Math.cos(ang)).addScaledVector(u, Math.sin(ang) * Math.cos(a)).addScaledVector(w, Math.sin(ang) * Math.sin(a)).multiplyScalar(1.004);
      pts.push(q.x, q.y, q.z);
    }
    this.circulo.geometry.dispose();
    this.circulo.geometry = new LineGeometry();
    this.circulo.geometry.setPositions(pts);
    this.circulo.computeLineDistances();
    this.circulo.visible = true;
    
  }

  voarPara(dir, dist) {
    this.seguir = false;
    const de = this.livre.position.clone();
    const alvo = dir.clone().normalize();
    if (semMovimento()) { this.livre.position.copy(alvo.multiplyScalar(dist)); return; }
    this.voo = { de: de.clone().normalize(), dDe: de.length(), giro: new THREE.Quaternion().setFromUnitVectors(de.clone().normalize(), alvo), dPara: dist, t: 0 };
    
  }

  voarParaCidade(dist = 3.1) { if (this.cidade) this.voarPara(deLatLon(this.cidade.lat, this.cidade.lon), dist); }

  voarParaEstacao() {
    if (!this.dirIss) return;
    // um pouco de lado, para ver o volume dela contra a borda da Terra
    const lado = this.dirIss.clone().cross(this.velIss).normalize();
    this.voarPara(this.dirIss.clone().addScaledVector(lado, 0.42).addScaledVector(this.velIss, 0.25), 2.5);
    this.seguir = true;
  }

  zoom(f) {
    const d = THREE.MathUtils.clamp(this.livre.position.length() * f, this.ctrl.minDistance, this.ctrl.maxDistance);
    this.voo = { de: this.livre.position.clone().normalize(), dDe: this.livre.position.length(), giro: new THREE.Quaternion(), dPara: d, t: semMovimento() ? 1 : 0.35 };
    
  }

  // ---------- escolher satélite
  posicaoNaTela(p, v) {
    v.copy(p).project(this.cam);
    return { x: ((v.x + 1) / 2) * this.larg, y: ((1 - v.y) / 2) * this.alt, z: v.z };
  }

  escondido(p) { // a Terra está na frente?
    const o = this.cam.position, d = p.clone().sub(o), L = d.length();
    d.divideScalar(L);
    const b = o.dot(d), q = b * b - (o.lengthSq() - 1);
    return q > 0 && -b - Math.sqrt(q) < L - 0.002 && -b - Math.sqrt(q) > 0;
  }

  achar(x, y, raio) {
    if (motor.pronto) {
      const m = (this.mAchar ??= new THREE.Matrix4()).multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(this.eci.matrixWorld);
      motor.matriz.set(m.elements);
      const o = (this.vAchar ??= new THREE.Vector3()).copy(this.cam.position).applyQuaternion((this.qAchar ??= new THREE.Quaternion()).copy(this.eci.quaternion).invert());
      motor.olho.set([o.x, o.y, o.z]); TIPOS.forEach((t, k) => { motor.ligados[k] = this.vivo ? this.ligados[t] : this.uni.uLiga.value[k]; });
      const i = motor.c.rede_achar(this.sats.length, x, y, this.larg, this.alt, raio);
      return i < 0 ? null : i;
    }
    const t = (this.relogio.agora() - this.base) / 1000, v = new THREE.Vector3(), q = new THREE.Vector3();
    let melhor = null, d2 = raio * raio;
    for (let i = 0; i < this.sats.length; i++) {
      if (!this.ligados[TIPOS[this.tipo[i]]]) continue;
      const j = i * 3, dt = t - this.t0[i];
      if (!this.p[j] && !this.p[j + 1]) continue;
      v.set(this.p[j] + this.v[j] * dt, this.p[j + 1] + this.v[j + 1] * dt, this.p[j + 2] + this.v[j + 2] * dt).applyQuaternion(this.eci.quaternion);
      const s = this.posicaoNaTela(v, q);
      const e = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (e < d2 && s.z < 1 && !this.escondido(v)) { d2 = e; melhor = i; }
    }
    return melhor;
  }

  ouvirPonteiro() {
    const el = this.render.domElement;
    let ini = null, ultimo = 0;
    const pos = (e) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    el.addEventListener('pointerdown', (e) => { ini = pos(e); });
    el.addEventListener('pointerup', (e) => {
      const [x, y] = pos(e);
      if (this.vivo && ini && Math.hypot(x - ini[0], y - ini[1]) < 6) this.escolher(this.achar(x, y, e.pointerType === 'touch' ? 26 : 12));
      ini = null;
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.vivo || e.pointerType === 'touch' || e.buttons || performance.now() - ultimo < 60) return;
      ultimo = performance.now();
      const i = this.achar(...pos(e), 10);
      el.style.cursor = i === null ? 'grab' : 'pointer';
      if (this.sel == null) this.mostrarDica(i);
    });
    el.addEventListener('pointerleave', () => { if (this.sel == null) this.mostrarDica(null); });
  }

  mostrarDica(i) { this.naDica = i; this.dica.larg = null; this.dica.hidden = i === null; if (i !== null) this.dica.textContent = this.sats[i].nome; }

  escolher(i) {
    this.sel = i;
    this.mostrarDica(i);
    this.orbitaSel.visible = false;
    if (i !== null) this.tracarOrbita(this.orbitaSel, this.sats[i].rec, this.relogio.agora());
    this.aoEscolher?.(i === null ? null : this.sats[i]);
    
  }

  // ---------- quadro (quem chama é o palco)
  medir(w, h) { Object.assign(this, { larg: w, alt: h }); }

  rotular(el, p, dx = 0, dy = 0) {
    const s = this.posicaoNaTela(p, this.vTela ??= new THREE.Vector3());
    const fora = s.z > 1 || this.escondido(p) || s.x < 0 || s.x > this.larg || s.y < 0 || s.y > this.alt;
    if (el.hidden !== fora) el.hidden = fora;
    if (fora) return;
    if (dx > 0 && s.x + dx + (el.larg ??= el.offsetWidth) > this.larg - 6) dx = -dx - el.larg; // não corta na borda
    el.style.transform = `translate3d(${(s.x + dx).toFixed(1)}px, ${(s.y + dy).toFixed(1)}px, 0)`;
  }

  /** Avança o céu: gira a Terra, move satélites, Sol e Estação. */
  mover(dt, t) {
    const ms = this.relogio.agora(), d = new Date(ms), g = gstime(d);
    if (this.fila.length) this.processarFila();
    this.recalcular(ms);
    this.eci.rotation.y = -g;
    this.eci.updateMatrixWorld();
    const s = paraCena(sunPos(jday(d)).rsun, this.vSol ??= new THREE.Vector3()).normalize();
    this.uni.uSol.value.copy(s);
    this.sol.copy(s).applyQuaternion(this.eci.quaternion);
    this.focoEci.copy(this.foco).applyQuaternion((this.qInv ??= new THREE.Quaternion()).copy(this.eci.quaternion).invert());
    this.luz.position.copy(this.sol).multiplyScalar(10);
    this.uni.uT.value = (ms - this.base) / 1000;
    this.uPt.uRelogio.value = t; this.uTerra.uRelogio.value = t % 600;
    this.uTerra.uGiro.value = (t * 0.000012) % 1;

    if (this.iss) {
      const e = this.estadoEci(this.iss, ms);
      if (e) {
        const p = paraCena(e.position).applyQuaternion(this.eci.quaternion);
        const v = paraCena(e.velocity).applyQuaternion(this.eci.quaternion).normalize();
        const cima = p.clone().normalize();
        if (this.seguir && !this.voo && this.dirIss) this.livre.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(this.dirIss, cima));
        this.dirIss = cima; this.velIss = v;
        const x = v.clone().addScaledVector(cima, -v.dot(cima)).normalize();
        this.estacao.matrixAutoUpdate = false;
        const dist = this.cam.position.distanceTo(p);
        const esc = THREE.MathUtils.clamp(dist * 0.1, 0.09, 0.4);
        this.estacao.matrix.makeBasis(x, cima, x.clone().cross(cima)).scale(new THREE.Vector3(esc, esc, esc)).setPosition(p);
        this.pIss = p;
        if (Math.abs(ms - this.orbitaDe) > 600_000) { this.tracarOrbita(this.orbita, this.iss, ms); this.orbitaDe = ms; }
      }
    }
    if (this.voo) {
      const f = this.voo;
      f.t = Math.min(1, f.t + dt / 1.5);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      const arco = Math.sin(Math.PI * k) * 0.35 * f.giro.angleTo(new THREE.Quaternion());
      this.livre.position.copy(f.de).applyQuaternion(new THREE.Quaternion().slerp(f.giro, k)).multiplyScalar(f.dDe + (f.dPara - f.dDe) * k + arco);
      if (f.t >= 1) this.voo = null;
    }
    this.ctrl.update();
  }

  /** Órbitas, cidade e nomes só aparecem quando o capítulo pede. */
  marcar(forca, nomes, soCidade = false) {
    const on = forca > 0.02;
    this.estacao.visible = on && !!this.pIss;
    this.orbita.visible = on && this.orbita.geometry.attributes.instanceStart != null;
    this.circulo.visible = nomes && !!this.cidade; this.pino.visible = (nomes || soCidade) && !!this.cidade;
    this.orbita.material.opacity = 0.9 * forca;
    if (!nomes) this.orbitaSel.visible = false;
    if (on && this.pIss) this.rotular(this.rotIss, this.pIss, 0, 26); else this.rotIss.hidden = true;
    if ((nomes || soCidade) && this.cidade) this.rotular(this.rotCidade, this.pino.position, 12, -10); else this.rotCidade.hidden = true;
    if ((nomes || this.curioso) && this.naDica != null) {
      const j = this.naDica * 3, q = this.uni.uT.value - this.t0[this.naDica];
      this.rotular(this.dica, new THREE.Vector3(this.p[j] + this.v[j] * q, this.p[j + 1] + this.v[j + 1] * q, this.p[j + 2] + this.v[j + 2] * q).applyQuaternion(this.eci.quaternion), 12, -10);
    } else if (!this.dica.hidden) this.dica.hidden = true;
  }
}
