// A Estação de perto: sólida, em desenho técnico e montada peça por peça, conforme a pessoa rola a página.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { criarCampo } from './campo.js';
import { carregarPecas, tracar, materialSolido } from './pecas.js';
import { criarEsquema } from './esquema.js';
import { motor } from './motor.js';

// Como cada grupo se mostra na vitrine: [ponta que vem para a frente, face que fica para cima, quanto a ponta aponta para a câmera, quanto a face tomba para a câmera]
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], mX = [-1, 0, 0], mY = [0, -1, 0], mZ = [0, 0, -1], asas = [X, Y, 0.12, 0.95], viga = [Z, Y, 0.5, 0.4], vigaP = [mZ, Y, 0.5, 0.4];
const POSES = { padrao: [X, Y, 0.55, 0.45], zvezda: [mX, Y, 0.45, 0.5], z1: [X, Y, 0.55, 0.4], p6: vigaP, asas_p6: asas, canadarm: [X, Y, 0.1, 0.2], quest: [Z, Y, 0.5, 0.45], viga0: viga, viga1: viga, radiadores: [Z, Y, 0.3, 0.9], viga34p: vigaP, asas_p4: asas, viga5: viga, viga34: viga, asas_s4: asas, columbus: [Z, Y, 0.55, 0.45], kibo: [mZ, Y, 0.55, 0.4], viga6: viga, asas_s6: asas, kibo_ef: [mZ, Y, 0.45, 0.55],
  poisk: [Y, X, 0.6, 0.4], tranquility: [mZ, mY, 0.4, 0.5], cupula: [mY, X, 0.8, 0.3], rassvet: [mY, X, 0.55, 0.4], leonardo: [X, Y, 0.55, 0.45], ams: [Z, Y, 0.35, 0.5], beam: [mX, Y, 0.55, 0.4], acoplagem: [X, Y, 0.6, 0.35], bishop: [mZ, Y, 0.65, 0.4], irosa: asas, nauka: [mY, X, 0.45, 0.6], prichal: [mY, X, 0.6, 0.4], naves: [X, Y, 0.3, 0.6] };
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function criarEstacaoDePerto(render, leve) {
  const uni = { uVar: { value: -200 }, uT: { value: 0 }, uPecas: { value: null } };
  const raiz = new THREE.Group(), dados = await carregarPecas(), { geo, pecas, ordem } = dados;
  const pm = new THREE.PMREMGenerator(render), amb = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const corpo = new THREE.Mesh(geo, materialSolido({ uni: { uVar: uni.uVar }, amb })); corpo.frustumCulled = false; corpo.castShadow = corpo.receiveShadow = !leve; raiz.add(corpo);
  const sombra = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  sombra.onBeforeCompile = (s) => { s.uniforms.uVar = uni.uVar; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ0=position.z;'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uVar; varying float vZ0;\nvoid main() { if(vZ0<uVar) discard;'); };
  corpo.customDepthMaterial = sombra;

  // ---------- montagem: de onde cada peça vem e quando chega (o movimento é feito em C++, cpp/montagem.cpp)
  const np = pecas.length, nomes = new Map(pecas.map((p, i) => [p.n, i])), poses = new Float32Array(np * 16), tex = new THREE.DataTexture(poses, 4, np, THREE.RGBAFormat, THREE.FloatType); uni.uPecas.value = tex;
  const grupos = ordem.map((g, i) => { const l = pecas.filter((p) => p.grupo === i), min = [0, 1, 2].map((e) => Math.min(...l.map((p) => p.min[e]))), max = [0, 1, 2].map((e) => Math.max(...l.map((p) => p.max[e]))); return { id: g, pecas: l, min, max, centro: min.map((a, e) => (a + max[e]) / 2), raio: Math.hypot(...max.map((a, e) => a - min[e])) / 2 }; });
  const ultimo = grupos.length - 2; // o último grupo é o foguete
  let ac = null; grupos.forEach((g, i) => { if (i > ultimo) return; ac = ac ? { min: ac.min.map((a, e) => Math.min(a, g.min[e])), max: ac.max.map((a, e) => Math.max(a, g.max[e])) } : { min: [...g.min], max: [...g.max] }; g.ate = { min: [...ac.min], max: [...ac.max] }; });
  const M = motor.pronto ? motor.f(motor.c.mon_pecas(), 128 * 16) : null, S = motor.pronto ? motor.f(motor.c.mon_saida(), 128 * 16) : null;
  const Z = motor.pronto ? motor.f(motor.c.mon_vitrines(), 128 * 20) : null, PR = motor.pronto ? motor.f(motor.c.mon_progresso(), 128) : null, EX = motor.pronto ? motor.f(motor.c.mon_expresso(), 128) : null, vitr = [0, 0, 0], entra = [0, 0, 0], eixo = [0, 1, 0], mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), qV = new THREE.Quaternion(), qI = new THREE.Quaternion(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3(), iR = new THREE.Matrix4(), vV = new THREE.Vector3();
  // na vitrine, partes que ficam longe umas das outras são aproximadas até quase se tocarem
  for (const b of grupos) {
    const n = b.pecas, meio = (p) => p.max.map((a, e) => (a - p.min[e]) / 2); for (const p of n) p.junto = [...p.centro];
    for (let e = 0; e < 3; e++) { let fim = null, anda = 0; for (const p of [...n].sort((x, y) => x.min[e] - y.min[e])) { const vao = Math.min(1.6, p.raio * 0.25); if (fim !== null && p.min[e] - fim > vao) anda += p.min[e] - fim - vao; fim = Math.max(fim ?? -1e9, p.max[e]); p.junto[e] -= anda; } }
    const min = [0, 1, 2].map((e) => Math.min(...n.map((p) => p.junto[e] - meio(p)[e]))), max = [0, 1, 2].map((e) => Math.max(...n.map((p) => p.junto[e] + meio(p)[e]))); n.forEach((p) => { p.junto = p.junto.map((q, e) => q - (min[e] + max[e]) / 2); });
    b.meia = max.map((q, e) => (q - min[e]) / 2); b.raioV = Math.hypot(...b.meia); b.mostra = POSES[b.id] ?? POSES.padrao;
  }
  if (M) pecas.forEach((p, i) => {
    const g = grupos[p.grupo], a = p.grupo ? grupos[Math.min(p.grupo - 1, ultimo)].ate : null, meio = a ? a.min.map((q, e) => (q + a.max[e]) / 2) : [0, 0, 0], d = p.centro.map((q, e) => q - meio[e]); d[1] += 6; const L = Math.hypot(...d) || 1, longe = 42 + p.raio * 1.3, j = g.pecas.indexOf(p), n = g.pecas.length;
    M.set([...p.centro, p.raio, ...d.map((q) => (q / L) * longe), p.grupo % 2 ? -1 : 1, n > 1 ? (j / n) * 0.12 : 0, 1, p.grupo, 0, ...p.junto, 0], i * 16);
  });
  // a viga P6 ficou anos em pé, em cima da Base Z1, e só em 2007 foi levada para a ponta: aqui também
  const p6 = { muda: ordem.indexOf('harmony'), q0: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0))), de: new THREE.Vector3(0, 5, -37.5), para: new THREE.Vector3(-7, 5.2, 0), m: new THREE.Matrix4(), k: 1, anda: 0, min: [-9, 5, -36], max: [-5, 19, 36] };
  const ehP6 = (g) => g === 'p6' || g === 'asas_p6', vQ = new THREE.Quaternion(), vP = new THREE.Vector3(), vM = new THREE.Matrix4(), vN = new THREE.Matrix4(), UM = new THREE.Vector3(1, 1, 1);
  const lugarP6 = (T) => { const k = p6.k = T > 90 ? 1 : PR ? suave(0, 1, p6.anda) : suave(p6.muda + 0.02, p6.muda + 0.5, T); vQ.identity().slerp(p6.q0, 1 - k); vP.copy(p6.para).lerp(p6.de, k); vP.y += Math.sin(Math.PI * k) * 26; p6.m.compose(vP, vQ, UM).multiply(vN.makeTranslation(-p6.de.x, -p6.de.y, -p6.de.z)); };
  const canto = (b, e, c, lado) => { const v = lado ? b.max[e] : b.min[e]; return ehP6(b.id) ? (lado ? p6.max[e] : p6.min[e]) * (1 - p6.k) + v * p6.k : v; };
  const linhas = tracar(dados), esquema = M ? criarEsquema(render, { geo, linhas }, uni, leve) : null;
  if (esquema) raiz.add(esquema.grupo);

  const campo = criarCampo([geo]);
  raiz.add(campo.grupo);

  // cargueiro: chega devagar e atraca na ponta dos módulos
  const nave = new THREE.Group(), pele = new THREE.MeshStandardMaterial({ color: '#e9ecf5', metalness: 0.3, roughness: 0.45, envMap: amb, envMapIntensity: 0.5 }), painel = new THREE.MeshStandardMaterial({ color: '#2b3a86', metalness: 0.4, roughness: 0.3, envMap: amb, side: THREE.DoubleSide });
  const cilindro = (r0, r1, h, x, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28).rotateZ(Math.PI / 2), mat); m.position.x = x; nave.add(m); };
  cilindro(1.9, 1.9, 4.2, 2.6, pele); cilindro(1.9, 0.9, 2.2, -0.6, pele); cilindro(0.75, 0.75, 0.8, -1.9, new THREE.MeshStandardMaterial({ color: '#555c74', metalness: 0.7, roughness: 0.4, envMap: amb }));
  for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6.4).rotateX(-Math.PI / 2), painel); q.position.set(3.2, 0, s * 5.4); nave.add(q); }
  const jatos = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7, 20, 1, true).rotateZ(Math.PI / 2).translate(-5.6, 0, 0), new THREE.ShaderMaterial({ uniforms: { uJ: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float d; void main(){ d=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uJ; varying float d; void main(){ gl_FragColor=vec4(vec3(.7,.82,1.)*pow(1.-d,2.)*uJ,1.); }' }));
  nave.add(jatos); nave.scale.setScalar(1.5); nave.visible = false; raiz.add(nave);
  const doca = new THREE.Vector3(18, 0, 0);

  return {
    raiz, corpo, uni, campo, esquema, grupos, ultimo, solidas: [geo], olhar: { o: [0, 0, 500], d: [0, 0, -1], f: 0 },
    /** Cantos que a câmera deve enquadrar. m: 0 = Estação inteira, 1 = só o que já chegou até T; w: quanto fechar na peça `g`. */
    pontosDaCaixa(m, T, foguete, w, g) {
      lugarP6(m > 0 ? T + (1 - m) * 99 : 99);
      const s = this.cantos ??= new Float32Array((ultimo + 1) * 24), alvo = grupos[g], f = m * (1 - suave(0.62, 1, foguete)) * (T < 0.01 ? 1 : 0); let q = 0, ax = grupos[0].centro;
      for (let i = 0; i <= ultimo; i++) {
        const b = grupos[i], k = i ? 1 - m * (1 - (PR && m > 0 ? suave(0.12, 0.92, PR[i]) : suave(0, 0.85, T - i + 0.15))) : 1;
        for (let c = 0; c < 8; c++) for (let e = 0; e < 3; e++) {
          let v = canto(b, e, c, (c >> e) & 1); v = ax[e] + (v - ax[e]) * k;
          if (f > 0) { const r = (c >> e) & 1 ? [-6, 8, 8][e] : [-36, -8, -8][e]; v += (r - v) * f; }
          s[q++] = v + (((c >> e) & 1 ? alvo.max[e] : alvo.min[e]) - v) * w;
        }
      }
      return s;
    },
    /** Centro do grupo agora, já no lugar em que as peças estão. */
    onde(g, out) {
      const b = grupos[g]; out.x = out.y = out.z = 0;
      for (const p of b.pecas) { const m = pecas.indexOf(p) * 16, c = p.centro, vivo = poses[m + 12] > 0.002; out.x += vivo ? poses[m] * c[0] + poses[m + 1] * c[1] + poses[m + 2] * c[2] + poses[m + 3] : c[0]; out.y += vivo ? poses[m + 4] * c[0] + poses[m + 5] * c[1] + poses[m + 6] * c[2] + poses[m + 7] : c[1]; out.z += vivo ? poses[m + 8] * c[0] + poses[m + 9] * c[1] + poses[m + 10] * c[2] + poses[m + 11] : c[2]; }
      const n = b.pecas.length; out.x /= n; out.y /= n; out.z /= n; return out;
    },
    /** Um ponto do espaço da peça `n`, levado para onde ela está agora. */
    ponto(n, x, y, z, out) {
      const i = nomes.get(n), p = pecas[i], G = p.giro, m = i * 16, a = p.de[0] + G[0] * x + G[3] * y + G[6] * z, b = p.de[1] + G[1] * x + G[4] * y + G[7] * z, c = p.de[2] + G[2] * x + G[5] * y + G[8] * z;
      out.x = poses[m] * a + poses[m + 1] * b + poses[m + 2] * c + poses[m + 3]; out.y = poses[m + 4] * a + poses[m + 5] * b + poses[m + 6] * c + poses[m + 7]; out.z = poses[m + 8] * a + poses[m + 9] * b + poses[m + 10] * c + poses[m + 11];
      // na face de trás? compara a distância até a câmera com a do centro da peça
      const [h, k, l] = p.centro, o = this.olhar.o, cx = poses[m] * h + poses[m + 1] * k + poses[m + 2] * l + poses[m + 3], cy = poses[m + 4] * h + poses[m + 5] * k + poses[m + 6] * l + poses[m + 7], cz = poses[m + 8] * h + poses[m + 9] * k + poses[m + 10] * l + poses[m + 11];
      out.atras = Math.hypot(out.x - o[0], out.y - o[1], out.z - o[2]) - Math.hypot(cx - o[0], cy - o[1], cz - o[2]) > 0.3 * Math.hypot(out.x - cx, out.y - cy, out.z - cz); return out;
    },
    /** Quanto o grupo `g` está na vitrine agora (0..1). */
    naVitrine: (g) => (PR ? (1 - EX[g]) * suave(0.26, 0.38, PR[g]) * (1 - suave(0.42, 0.52, PR[g])) : 0),
    tocada(o, d) {
      let melhor = null, nota = 1e9;
      pecas.forEach((p, i) => {
        if (p.grupo > ultimo || poses[i * 16 + 12] < 0.9) return; let a = -1e9, b = 1e9;
        for (let e = 0; e < 3; e++) { const alto = ehP6(p.g) && p6.k < 0.5, t1 = ((alto ? p6.min[e] : p.min[e]) - 0.3 - o[e]) / d[e], t2 = ((alto ? p6.max[e] : p.max[e]) + 0.3 - o[e]) / d[e]; a = Math.max(a, Math.min(t1, t2)); b = Math.min(b, Math.max(t1, t2)); }
        if (a > b || b < 0) return; const n = a + p.raio * 1.5; if (n < nota) { nota = n; melhor = p.grupo; } // peças pequenas têm preferência
      });
      return melhor;
    },
    /** varredura 0 = sólida, 1 = desenho; T = quantas peças já chegaram; gramado e chega 0..1; altura em metros */
    estado({ varredura: vr, T, foguete, tracado, tracos, grade, guias, fundo, foco, gramado, altura, chega }, dt, t) {
      const varredura = esquema ? vr : 0;
      uni.uVar.value = varredura <= 0 ? -200 : varredura >= 1 ? 200 : -62 + varredura * 124; uni.uT.value = t % 1000;
      corpo.visible = varredura < 1 || !esquema;
      campo.atualizar(gramado, altura, dt, t);
      if (esquema) {
        const U = esquema.U, ativo = varredura > 0; esquema.grupo.visible = ativo || grade > 0; for (const q of esquema.telas) q.visible = false;
        U.uForca.value = ativo ? 1 : 0; U.uDes.value = tracado; U.uTracos.value = ativo ? tracos : 0; U.uFundo.value = fundo; U.uGrade.value = grade; U.uGuias.value = guias; U.uFoco.value = foco; U.uChega.value = tracado < 1 ? -9 + tracado * 9 : this.chegou ?? T;
        if (ativo) {
          const { o, d, f, v, cima, lado, tan, larg, perto, longe } = this.olhar;
          // de quem é a vez: a rolagem escolhe, o tempo da montagem é dela mesma (cpp/montagem.cpp)
          const vez = T >= ultimo + 0.9 ? ultimo + 1 : Math.floor(T), salta = !this.rodando || t - this.rodando > 0.6; this.rodando = t; this.vez = vez;
          motor.c.mon_ritmo(ultimo + 1, vez, dt, vez > ultimo ? 2 : 1, salta ? 1 : 0);
          const vai6 = vez >= p6.muda ? 1 : 0; p6.anda = salta ? vai6 : Math.min(1, Math.max(0, p6.anda + (vai6 ? 1 : -1) * dt / 1.5)); this.chegou = salta ? T : (this.chegou ?? T) + (vez - (this.chegou ?? T)) * (1 - Math.exp(-dt * 3));
          // vitrine: um ponto entre a câmera e a Estação em que a peça cabe folgada no espaço livre da tela
          lugarP6(T);
          const expor = (g, puxa, volta, recua) => {
            const b = grupos[g];
            // pose: a ponta escolhida vira para a direita e para a câmera, com a face escolhida para cima
            const [ponta, face, frente, tomba] = b.mostra; e1.fromArray(lado).multiplyScalar(Math.sqrt(1 - frente * frente)).addScaledVector(e3.fromArray(v), -frente).addScaledVector(e2.fromArray(cima), 0.16).normalize();
            e2.fromArray(cima).multiplyScalar(Math.cos(tomba)).addScaledVector(e3, -Math.sin(tomba)); e2.addScaledVector(e1, -e2.dot(e1)).normalize(); mA.makeBasis(e1, e2, e3.crossVectors(e1, e2)); e1.fromArray(ponta); e2.fromArray(face); mB.makeBasis(e1, e2, e3.crossVectors(e1, e2)).transpose(); qV.setFromRotationMatrix(mA.multiply(mB)); if (volta) qV.premultiply(qI.setFromAxisAngle(e1.fromArray(cima), volta));
            // distância em que ela cabe: largura e altura da caixa já virada
            const caixa = (w) => { e1.fromArray(w).applyQuaternion(qI.copy(qV).invert()); return Math.abs(e1.x) * b.meia[0] + Math.abs(e1.y) * b.meia[1] + Math.abs(e1.z) * b.meia[2]; };
            const quer = Math.max(caixa(lado) / (larg * 0.86), caixa(cima) / (tan * 0.86)) + caixa(v) * 0.55, D = Math.min(longe * 0.8, Math.max(perto * 1.4 + b.raioV * 0.2, quer));
            for (let e = 0; e < 3; e++) { vitr[e] = o[e] + v[e] * D; eixo[e] = cima[e]; }
            if (ehP6(b.id) && p6.k < 1) { qV.premultiply(qI.setFromRotationMatrix(p6.m).invert()); vV.fromArray(entra).applyQuaternion(qI).toArray(entra); iR.copy(p6.m).invert(); vV.fromArray(vitr).applyMatrix4(iR).toArray(vitr); vV.fromArray(eixo).transformDirection(iR).toArray(eixo); }
            const alt = larg * 3 < tan ? 1 : 0, lx = D * larg * (alt ? 3.4 : 2.7) + b.raioV * 0.5, ly = D * tan * 0.35 * (g % 2 ? 1 : -0.6); // entra pela direita da tela
            for (let e = 0; e < 3; e++) entra[e] = lado[e] * lx + cima[e] * ly;
            if (recua > 0) for (let e = 0; e < 3; e++) vitr[e] += (b.centro[e] - vitr[e]) * recua;
            Z.set([...b.centro, puxa, ...vitr, D / quer, ...eixo, 1, qV.x, qV.y, qV.z, qV.w, ...entra, 0], g * 20);
          };
          const { g: gi, w: wi, volta } = this.olhar.inspecao ?? { g: -1, w: 0, volta: 0 };
          if (v) for (let g = 1; g <= ultimo; g++) if (PR[g] > 0 && PR[g] < 1 && (g !== gi || wi < 0.001)) expor(g, 0, 0, suave(0, 0.6, wi)); else if (g === vez && PR[g] <= 0) expor(g, 0, 0, 0);
          if (v && gi >= 0 && PR[gi] >= 1) { expor(gi, wi, volta, 0); this.olhar.antes = gi; }
          motor.c.mon_passo(np, dt, 0, ...o, ...d, f, 9); poses.set(S.subarray(0, np * 16));
          // o foguete traz a primeira peça: sobe, larga o estágio e abre a coifa
          const sobe = 1 - suave(0, 0.42, foguete) , larga = suave(0.45, 0.8, foguete), abre = suave(0.55, 0.95, foguete), forca = suave(0, 0.12, foguete) * (1 - suave(0.8, 1, foguete)), voo = -150 * sobe * sobe + Math.sin(t * 13) * 0.05 * (1 - sobe) * forca;
          // enquanto há peça na vitrine o resto recua, sem piscar a cada troca
          let mostra = 0; for (let g = 1; g <= ultimo; g++) mostra = Math.max(mostra, (1 - EX[g]) * suave(0.02, 0.2, PR[g]) * (1 - suave(0.5, 0.78, PR[g])));
          this.foca = (this.foca ?? 0) + (mostra - (this.foca ?? 0)) * (1 - Math.exp(-dt * 3.2)); U.uVitrine.value = Math.max(this.foca, wi);
U.uRisco.value = forca * (1 - suave(0.5, 0.9, foguete));
          pecas.forEach((p, i) => {
            const m = i * 16;
            if (ehP6(p.g) && p6.k < 1) { const q = poses; vM.set(q[m], q[m + 1], q[m + 2], q[m + 3], q[m + 4], q[m + 5], q[m + 6], q[m + 7], q[m + 8], q[m + 9], q[m + 10], q[m + 11], 0, 0, 0, 1).premultiply(p6.m); const r = vM.elements; for (let l = 0; l < 3; l++) for (let c = 0; c < 4; c++) q[m + l * 4 + c] = r[c * 4 + l]; }
            if (p.grupo === 0) { poses[m + 3] += voo; poses[m + 12] *= T >= 1 ? 1 : suave(0.02, 0.1, foguete); poses[m + 13] = Math.max(poses[m + 13] * 0.2, Math.exp(-Math.max(0, foguete - 0.7) * 9) * suave(0.6, 0.7, foguete)); }
            if (p.n === 'zarya_asas') { const k = 0.08 + 0.92 * suave(0.8, 1, foguete); for (let e = 8; e < 12; e++) poses[m + e] *= k; poses[m + 12] *= suave(0.74, 0.82, foguete); }
            if (p.g !== 'foguete') return;
            const lado = p.n === 'coifa_a' ? 1 : p.n === 'coifa_b' ? -1 : 0, a = lado * abre * 0.55, c = Math.cos(a), s = Math.sin(a), px = -28.3; // dobradiça na base
            poses.set([c, 0, s, px - c * px + voo - (lado ? abre * 6 : larga * 70), 0, 1, 0, 0, -s, 0, c, s * px + lado * abre * 9, -Math.max(0.0001, forca), 0, 0, p.grupo], m);
          });
          tex.needsUpdate = true;
        }
      }
      nave.visible = chega > 0.01;
      if (nave.visible) {
        const k = 1 - (1 - Math.min(1, chega)) ** 2, falta = 1 - k;
        nave.position.copy(doca); nave.position.x += falta * 14 + Math.sin(falta * 3.14) * 9; nave.position.y += falta * falta * 58; nave.position.z += Math.sin(falta * 2.2) * 20;
        nave.rotation.set(falta * 1.1, Math.sin(falta * 2.2) * 0.35, falta * 0.18);
        jatos.material.uniforms.uJ.value = falta > 0.02 ? Math.max(0, Math.sin(t * 9) * Math.sin(t * 2.3)) * Math.min(1, falta * 8) * 0.8 : 0;
      }
    },
  };
}
