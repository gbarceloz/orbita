// Acabamento da imagem: a cena é filmada em 16 bits por cor e passa por brilho, raios de Sol, refração da névoa e grão.
// Em aparelhos leves nada disto roda: a cena vai direto para a tela.
import * as THREE from 'three';

const VERT = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
export const GLSL_NEVOA = /* glsl */`
// tinta da camada de fluido: r = quente, g = fria. O relevo da densidade dá o aspecto de seda.
vec3 nevoa(sampler2D t, vec2 p, vec2 px){
  vec4 c=texture2D(t,p); float d=c.r+c.g;
  float gx=dot(texture2D(t,p+vec2(px.x,0.)).rg-texture2D(t,p-vec2(px.x,0.)).rg,vec2(1.)), gy=dot(texture2D(t,p+vec2(0.,px.y)).rg-texture2D(t,p-vec2(0.,px.y)).rg,vec2(1.));
  float luz=clamp(.55+(gx*.6+gy*.8)*3.2,0.,1.8);
  vec3 q=vec3(1.,.5,.24)*c.r+vec3(.2,.34,1.)*c.g+vec3(.75,.3,.75)*sqrt(max(c.r*c.g,0.))*.6;
  return q*luz/(1.+d*.8);
}`;

export function criarAcabamento(render, nevoaTex, nevoaPx) {
  const gl = render.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const alvo = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const cenaRT = alvo({ depthBuffer: true, stencilBuffer: true, samples: 4, resolveDepthBuffer: false, resolveStencilBuffer: false }); // copiar a profundidade custaria 15 ms por quadro no Windows, e ninguém a usa depois
  cenaRT.texture.colorSpace = THREE.SRGBColorSpace;
  cenaRT.isXRRenderTarget = true; // mantém tom e cor iguais aos da tela, para o acabamento somar por cima
  const NIVEIS = 6, desce = Array.from({ length: NIVEIS }, () => alvo()), sobe = Array.from({ length: NIVEIS - 1 }, () => alvo()), raios = alvo();
  const cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 v;\n${frag}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const T = () => ({ value: null }), P = () => ({ value: new THREE.Vector2() });

  const mClaro = mat(/* glsl */`uniform sampler2D t; uniform vec2 px;
vec3 l(vec2 o){ vec3 c=min(texture2D(t,v+o*px).rgb,vec3(4.)); return c*c/(1.+max(c.r,max(c.g,c.b))*.35); }
void main(){ vec3 c=(l(vec2(-1.,-1.))+l(vec2(1.,-1.))+l(vec2(-1.,1.))+l(vec2(1.,1.)))*.25; float b=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.42,1.15,b),1.); }`, { t: T(), px: P() });
  const mDesce = mat(/* glsl */`uniform sampler2D t; uniform vec2 px; vec3 l(float x,float y){ return texture2D(t,v+vec2(x,y)*px).rgb; }
void main(){ vec3 a=l(-2.,2.)+l(2.,2.)+l(-2.,-2.)+l(2.,-2.), b=l(0.,2.)+l(-2.,0.)+l(2.,0.)+l(0.,-2.), c=l(-1.,1.)+l(1.,1.)+l(-1.,-1.)+l(1.,-1.); gl_FragColor=vec4(l(0.,0.)*.125+a*.03125+b*.0625+c*.125,1.); }`, { t: T(), px: P() });
  const mSobe = mat(/* glsl */`uniform sampler2D t,b; uniform vec2 px; uniform float k; vec3 l(float x,float y){ return texture2D(t,v+vec2(x,y)*px).rgb; }
void main(){ vec3 c=l(-1.,1.)+l(1.,1.)+l(-1.,-1.)+l(1.,-1.)+2.*(l(0.,1.)+l(-1.,0.)+l(1.,0.)+l(0.,-1.))+4.*l(0.,0.); gl_FragColor=vec4(texture2D(b,v).rgb+c/16.*k,1.); }`, { t: T(), b: T(), px: P(), k: { value: 0.9 } });
  const mRaios = mat(/* glsl */`uniform sampler2D t; uniform vec2 sol; uniform float asp,semente;
void main(){ vec2 d=(sol-v)/36.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))+semente)); vec2 p=v+d*j; vec3 s=vec3(0.); float k=1.;
  for(int i=0;i<34;i++){ vec2 q=(p-sol)*vec2(asp,1.); s+=texture2D(t,p).rgb*k*exp(-dot(q,q)*9.); p+=d; k*=.955; }
  vec2 e=(v-sol)*vec2(asp,1.); gl_FragColor=vec4(s/14.*exp(-dot(e,e)*.9),1.); }`, { t: T(), sol: P(), asp: { value: 1 }, semente: { value: 0 } });
  const u = { t: T(), b: T(), r: T(), flu: { value: nevoaTex }, fpx: { value: nevoaPx }, asp: { value: 1 }, brilho: { value: 0.6 }, forcaR: { value: 0 }, forcaF: { value: 0 }, aber: { value: 0 }, tempo: { value: 0 }, onda: { value: new THREE.Vector4(0.5, 0.5, 9, 0) } };
  const mFinal = mat(/* glsl */`uniform sampler2D t,b,r,flu; uniform vec2 fpx; uniform float asp,brilho,forcaR,forcaF,aber,tempo; uniform vec4 onda; ${GLSL_NEVOA}
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 c=v-.5; vec4 f=texture2D(flu,v);
  vec2 desvio=-f.ba*vec2(.0021,.0036)*min(1.,forcaF*2.);                       // o ar em movimento entorta a luz
  desvio/=1.+length(desvio)*70.;                                              // um puxão forte não pode trazer para o Sol a cor de outro lugar
  vec2 o=(v-onda.xy)*vec2(asp,1.); float d=length(o), a=d-onda.z; desvio+=normalize(o+1e-5)/vec2(asp,1.)*exp(-a*a*420.)*onda.w*.016; // anel do toque
  vec2 p=v+desvio, k=c*dot(c,c)*aber+desvio*.1;
  vec3 cor=vec3(texture2D(t,p+k).r,texture2D(t,p).g,texture2D(t,p-k).b);
  vec3 bl=texture2D(b,p).rgb; cor+=bl*brilho*(1.-min(cor,vec3(1.))*.55);
  cor+=texture2D(r,p).rgb*vec3(1.,.82,.62)*forcaR;
  cor+=nevoa(flu,v,fpx)*forcaF;
  cor*=1.-dot(c,c)*.34;
  float g=h(gl_FragCoord.xy+fract(tempo)*517.)+h(gl_FragCoord.yx+fract(tempo*1.7)*311.)-1.;
  cor+=g*(.0045+.012*(1.-smoothstep(0.,.5,dot(cor,vec3(.333)))));               // grão fino: some com as faixas nos degradês escuros
  gl_FragColor=vec4(cor,1.); }`, u);

  const passar = (m, para) => { quad.material = m; render.setRenderTarget(para); render.render(quad, cam); };
  let L = 0, A = 0;
  return {
    u, cenaRT,
    medir(l, a) {
      if (l === L && a === A) return; L = l; A = a;
      cenaRT.setSize(l, a); let w = l, h = a;
      for (let i = 0; i < NIVEIS; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); desce[i].setSize(w, h); if (i < NIVEIS - 1) sobe[i].setSize(w, h); }
      raios.setSize(Math.max(2, l >> 2), Math.max(2, a >> 2));
    },
    /** sol: posição na tela (0..1) e quanto dele aparece */
    filmar(cena, camera, { sol, aspecto, t }) {
      render.setRenderTarget(cenaRT); render.render(cena, camera);
      const auto = render.shadowMap.autoUpdate; render.shadowMap.autoUpdate = false;
      mClaro.uniforms.t.value = cenaRT.texture; mClaro.uniforms.px.value.set(1 / L, 1 / A); passar(mClaro, desce[0]);
      for (let i = 1; i < NIVEIS; i++) { mDesce.uniforms.t.value = desce[i - 1].texture; mDesce.uniforms.px.value.set(1 / desce[i - 1].width, 1 / desce[i - 1].height); passar(mDesce, desce[i]); }
      let de = desce[NIVEIS - 1];
      for (let i = NIVEIS - 2; i >= 0; i--) { mSobe.uniforms.t.value = de.texture; mSobe.uniforms.b.value = desce[i].texture; mSobe.uniforms.px.value.set(1 / de.width, 1 / de.height); passar(mSobe, sobe[i]); de = sobe[i]; }
      if (sol.z > 0.01) { mRaios.uniforms.t.value = desce[1].texture; mRaios.uniforms.sol.value.set(sol.x, sol.y); mRaios.uniforms.asp.value = aspecto; mRaios.uniforms.semente.value = (t * 7.1) % 1; passar(mRaios, raios); }
      u.t.value = cenaRT.texture; u.b.value = sobe[0].texture; u.r.value = raios.texture; u.forcaR.value = sol.z > 0.01 ? sol.z : 0; u.asp.value = aspecto; u.tempo.value = t % 97;
      passar(mFinal, null);
      render.shadowMap.autoUpdate = auto;
    },
  };
}
