// Formato .orb: cada geometria da Estação uma vez só, em 16 bits, e a lista de peças que as repetem.
// Módulo puro: usado pela página e pelo script que prepara a luz.
export function lerOrb(buf) {
  const d = new DataView(buf); if (d.getUint32(0, false) !== 0x4f524231) throw new Error('arquivo .orb inválido');
  const n = d.getUint32(4, true), cab = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), base = 8 + n, alin = (x) => (x + 3) & ~3;
  let fim = base;
  const geos = cab.geos.map((g) => {
    let o = base + g.o; const q = new Uint16Array(buf, o, g.v * 3); o = alin(o + g.v * 6); const nor = new Int8Array(buf, o, g.v * 3); o = alin(o + g.v * 3); const mat = new Uint8Array(buf, o, g.v); o = alin(o + g.v); const ind = new Uint16Array(buf, o, g.i); fim = Math.max(fim, alin(o + g.i * 2));
    const pos = new Float32Array(g.v * 3); for (let i = 0; i < pos.length; i++) pos[i] = g.lo[i % 3] + q[i] * g.esc[i % 3];
    return { pos, nor, mat, ind };
  });
  return { geos, pecas: cab.pecas, ordem: cab.ordem, fim };
}

/** Junta todas as peças numa malha só. O foguete fica por último, para poder ser deixado de fora. */
export function montarOrb({ geos, pecas, ordem }) {
  const lista = [...pecas].sort((a, b) => ordem.indexOf(a.g) - ordem.indexOf(b.g));
  const nv = lista.reduce((s, p) => s + geos[p.geo].pos.length / 3, 0), ni = lista.reduce((s, p) => s + geos[p.geo].ind.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), jeito = new Uint8Array(nv * 4), ind = new Uint32Array(ni); let v = 0, k = 0, corte = 0;
  lista.forEach((p, id) => {
    const g = geos[p.geo], G = p.giro, n = g.pos.length / 3; p.v0 = v; p.nv = n; p.i0 = k; p.ni = g.ind.length; p.min = [1e9, 1e9, 1e9]; p.max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], [a, b, c] = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], w = v + i;
      for (let e = 0; e < 3; e++) { const q = p.de[e] + G[e] * x + G[3 + e] * y + G[6 + e] * z; pos[w * 3 + e] = q; if (q < p.min[e]) p.min[e] = q; if (q > p.max[e]) p.max[e] = q; nor[w * 4 + e] = Math.max(-127, Math.min(127, Math.round(G[e] * a + G[3 + e] * b + G[6 + e] * c))); }
      jeito[w * 4] = id; jeito[w * 4 + 1] = g.mat[i];
    }
    for (let i = 0; i < g.ind.length; i++) ind[k++] = g.ind[i] + v;
    v += n; p.grupo = ordem.indexOf(p.g); p.centro = p.min.map((a, e) => (a + p.max[e]) / 2); p.raio = Math.hypot(...p.max.map((a, e) => a - p.min[e])) / 2;
    if (p.g !== 'foguete') corte = k;
  });
  return { pos, nor, jeito, ind, pecas: lista, corte, nv };
}
