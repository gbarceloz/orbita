// A Estação de perto: o modelo feito no Blender, para girar com o dedo.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { carregarEstacao } from './globo.js';

export async function montarEstacao(caixa) {
  const render = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  render.setPixelRatio(Math.min(devicePixelRatio, 2));
  render.toneMapping = THREE.ACESFilmicToneMapping;
  render.toneMappingExposure = 0.95;
  render.shadowMap.enabled = true;
  render.shadowMap.type = THREE.PCFShadowMap;
  const cena = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(render);
  cena.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  cena.environmentIntensity = 0.45;
  const sol = new THREE.DirectionalLight('#fff1dc', 4);
  sol.position.set(60, 90, 50);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 250 });
  sol.shadow.bias = -0.0008;
  sol.shadow.normalBias = 0.12;
  const rebate = new THREE.DirectionalLight('#ff9d6b', 1.1);
  rebate.position.set(-40, -80, -10);
  cena.add(sol, rebate);

  const m = await carregarEstacao();
  m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  cena.add(m);

  const cam = new THREE.PerspectiveCamera(30, 1, 1, 800);
  cam.position.set(105, 78, 100);
  const c = new OrbitControls(cam, render.domElement);
  c.target.set(-3, 0, 0);
  const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
  Object.assign(c, { enablePan: false, enableZoom: false, enableDamping: true, rotateSpeed: 0.6, autoRotate: !parado, autoRotateSpeed: 0.7 });
  c.addEventListener('start', () => { c.autoRotate = false; });
  render.domElement.style.touchAction = 'pan-y';
  caixa.append(render.domElement);
  caixa.classList.add('pronto');

  const medir = () => {
    const w = caixa.clientWidth, h = caixa.clientHeight;
    if (!w || !h) return;
    render.setSize(w, h);
    cam.aspect = w / h;
    cam.zoom = Math.min(1.1, (w / h) * 0.64); // a envergadura inteira cabe em qualquer giro
    cam.updateProjectionMatrix();
  };
  new ResizeObserver(medir).observe(caixa);
  medir();
  let ativo = false;
  const laco = () => { if (!ativo) return; c.update(); render.render(cena, cam); requestAnimationFrame(laco); };
  new IntersectionObserver(([e]) => { const antes = ativo; ativo = e.isIntersecting; if (ativo && !antes) laco(); }).observe(caixa);
}
