// Ponte com as camadas em C++ (pasta cpp/), compiladas para WebAssembly.
// Se o navegador não tiver WebAssembly com SIMD, `motor.pronto` fica falso e cada parte da página usa o caminho em JavaScript.
export const MAX_SAT = 16000;
const CONSTANTES = ['mo', 'mdot', 'argpo', 'argpdot', 'nodeo', 'nodedot', 'nodecf', 'cc1', 'bcc4', 'bcc5', 't2cof', 't3cof', 't4cof', 't5cof', 'omgcof', 'eta', 'xmcof', 'delmo', 'd2', 'd3', 'd4', 'sinmao',
  'no', 'ecco', 'sini', 'cosi', 'aycof', 'xlcof', 'con41', 'x1mth2', 'x7thm1', 'a0', 'atraso'];
const XKE = 60 / Math.sqrt(6378.135 ** 3 / 398600.8);

export const motor = { pronto: false };

export async function ligarMotor(origem) {
  try {
    const { instance } = origem instanceof Uint8Array || origem instanceof ArrayBuffer
      ? await WebAssembly.instantiate(origem)
      : await WebAssembly.instantiateStreaming(fetch(origem)).catch(async () => WebAssembly.instantiate(await (await fetch(origem)).arrayBuffer()));
    const c = instance.exports, mem = c.memory.buffer;
    const f = (p, n) => new Float32Array(mem, p, n);
    if (c.orb_quantas() !== CONSTANTES.length) throw new Error('motor.wasm de outra versão');
    Object.assign(motor, {
      c, f, mem,
      k: new Float64Array(mem, c.orb_constantes(), CONSTANTES.length * MAX_SAT),
      pos: f(c.orb_pos(), MAX_SAT * 3), vel: f(c.orb_vel(), MAX_SAT * 3), t0: f(c.orb_t0(), MAX_SAT), tipo: f(c.orb_tipo(), MAX_SAT),
      matriz: f(c.rede_matriz(), 16), olho: f(c.rede_olho(), 4), ligados: f(c.rede_ligados(), 8),
      pronto: true,
    });
  } catch (e) { motor.pronto = false; motor.erro = e; }
  return motor;
}

/** Entrega um satélite à camada de órbitas. Devolve falso quando ele é de órbita alta e fica com o satellite.js. */
export function registrar(i, rec, baseMs) {
  if (!motor.pronto || rec.method === 'd' || rec.error) return false;
  const simples = rec.isimp === 1, v = {
    bcc4: rec.bstar * rec.cc4, bcc5: simples ? 0 : rec.bstar * rec.cc5, sini: Math.sin(rec.inclo), cosi: Math.cos(rec.inclo), a0: (XKE / rec.no) ** (2 / 3),
    atraso: ((baseMs / 86_400_000 + 2440587.5 - rec.jdsatepoch) - (rec.jdsatepochF ?? 0)) * 1440,
    ...(simples && { omgcof: 0, xmcof: 0, d2: 0, d3: 0, d4: 0, t3cof: 0, t4cof: 0, t5cof: 0 }),
  };
  CONSTANTES.forEach((n, j) => { motor.k[j * MAX_SAT + i] = v[n] ?? rec[n] ?? 0; });
  return true;
}
