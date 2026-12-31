// Camada 1: órbitas. O modelo SGP4 (parte de órbita baixa, período < 225 min) calculado de dois em dois satélites.
// Segue as mesmas equações do satellite.js (Vallado et al., 2006); os testes comparam os dois.
#include "comum.h"

enum { MO, MDOT, ARGPO, ARGPDOT, NODEO, NODEDOT, NODECF, CC1, BCC4, BCC5, T2, T3, T4, T5, OMGCOF, ETA, XMCOF, DELMO, D2_, D3_, D4_, SINMAO,
  NO, ECCO, SINI, COSI, AYCOF, XLCOF, CON41, X1MTH2, X7THM1, A0, ATRASO, QUANTAS };

alignas(16) static double K[QUANTAS][MAX_SAT];
alignas(16) static float pos[MAX_SAT * 3], vel[MAX_SAT * 3], t0[MAX_SAT];
alignas(16) float agoraX[MAX_SAT], agoraY[MAX_SAT], agoraZ[MAX_SAT], tipoSat[MAX_SAT];

constexpr double RT = 6378.135, XKE = 0.074366916133173422 /* 1/min, WGS-72 */, J2 = 0.001082616, VKM = RT * XKE / 60.0, RAIO = 6378.137;

EXPORTA double *orb_constantes() { return &K[0][0]; }
EXPORTA int orb_quantas() { return QUANTAS; }
EXPORTA float *orb_pos() { return pos; }
EXPORTA float *orb_vel() { return vel; }
EXPORTA float *orb_t0() { return t0; }
EXPORTA float *orb_tipo() { return tipoSat; }
EXPORTA float *orb_agora_ptr(int e) { return e == 0 ? agoraX : e == 1 ? agoraY : agoraZ; }

/** Recalcula os satélites [de, ate) para `min` minutos depois da base; `s` é o mesmo instante em segundos, para a placa de vídeo. */
EXPORTA void orb_calcular(int de, int ate, double min, float s) {
  de &= ~1;
  for (int i = de; i < ate; i += 2) {
#define k(n) D2::ler(&K[n][i])
    if (K[NO][i] == 0 && K[NO][i + 1] == 0) continue; // vagas e órbitas altas ficam com o JavaScript
    D2 t = k(ATRASO) + min, tq = t * t, tc = tq * t, tqq = tc * t;
    D2 xmdf = k(MO) + k(MDOT) * t, argpdf = k(ARGPO) + k(ARGPDOT) * t, node = k(NODEO) + k(NODEDOT) * t + k(NODECF) * tq;
    D2 sx, cx; senoCosseno(xmdf, sx, cx);
    D2 dm = 1.0 + k(ETA) * cx, temp = k(OMGCOF) * t + k(XMCOF) * (dm * dm * dm - k(DELMO));
    D2 mm = xmdf + temp, argp = argpdf - temp;
    D2 tempa = 1.0 - k(CC1) * t - k(D2_) * tq - k(D3_) * tc - k(D4_) * tqq;
    D2 sm, cm; senoCosseno(mm, sm, cm);
    D2 tempe = k(BCC4) * t + k(BCC5) * (sm - k(SINMAO));
    D2 templ = k(T2) * tq + k(T3) * tc + tqq * (k(T4) + t * k(T5));
    D2 am = k(A0) * tempa * tempa, nm = D2::de(XKE) / (am * raiz(am));
    D2 em = k(ECCO) - tempe;
    v128_t ruim = wasm_v128_or(wasm_f64x2_ge(em.v, wasm_f64x2_splat(1)), wasm_f64x2_lt(em.v, wasm_f64x2_splat(-0.001)));
    em = maior(em, D2::de(1e-6));
    mm = mm + k(NO) * templ;
    D2 sa, ca; senoCosseno(argp, sa, ca);
    D2 inv = D2::de(1) / (am * (1.0 - em * em));
    D2 axnl = em * ca, aynl = em * sa + inv * k(AYCOF);
    D2 u = mm + argp + inv * k(XLCOF) * axnl, e = u, se, ce;
    for (int n = 0; n < 10; n++) { // Kepler, por Newton
      senoCosseno(e, se, ce);
      D2 d = (u - aynl * ce + axnl * se - e) / (1.0 - ce * axnl - se * aynl);
      d = maior(D2::de(-0.95), menor(D2::de(0.95), d));
      e = e + d;
      if (!wasm_v128_any_true(wasm_f64x2_ge(modulo(d).v, wasm_f64x2_splat(1e-12)))) break;
    }
    D2 ecose = axnl * ce + aynl * se, esine = axnl * se - aynl * ce, el2 = axnl * axnl + aynl * aynl;
    D2 pl = am * (1.0 - el2), rl = am * (1.0 - ecose), rdotl = raiz(am) * esine / rl, rvdotl = raiz(pl) / rl, betal = raiz(1.0 - el2);
    D2 tq2 = esine / (1.0 + betal), ar = am / rl;
    D2 su = ar * (se - aynl - axnl * tq2), cu = ar * (ce - axnl + aynl * tq2), s2 = (cu + cu) * su, c2 = 1.0 - 2.0 * su * su;
    D2 ip = D2::de(1) / pl, t1 = 0.5 * J2 * ip, t2 = t1 * ip, si = k(SINI), ci = k(COSI);
    D2 mrt = rl * (1.0 - 1.5 * t2 * betal * k(CON41)) + 0.5 * t1 * k(X1MTH2) * c2;
    ruim = wasm_v128_or(ruim, wasm_f64x2_lt(mrt.v, wasm_f64x2_splat(1)));
    // correções curtas: giram o ângulo por um valor pequeno, sem arco-tangente
    D2 da = -0.25 * t2 * k(X7THM1) * s2, sd, cd; senoCosseno(da, sd, cd);
    D2 ss = su * cd + cu * sd, cs = cu * cd - su * sd;
    D2 sn, cn; senoCosseno(node + 1.5 * t2 * ci * s2, sn, cn);
    D2 dx = 1.5 * t2 * ci * si * c2, sdx, cdx; senoCosseno(dx, sdx, cdx);
    D2 sinc = si * cdx + ci * sdx, cinc = ci * cdx - si * sdx;
    D2 mv = rdotl - nm * t1 * k(X1MTH2) * s2 * (1.0 / XKE), rv = rvdotl + nm * t1 * (k(X1MTH2) * c2 + 1.5 * k(CON41)) * (1.0 / XKE);
    D2 xmx = D2::de(0) - sn * cinc, xmy = cn * cinc;
    D2 ux = xmx * ss + cn * cs, uy = xmy * ss + sn * cs, uz = sinc * ss;
    D2 vx = xmx * cs - cn * ss, vy = xmy * cs - sn * ss, vz = sinc * cs;
    D2 kp = mrt * (RT / RAIO), z = D2::de(0); double kv = VKM / RAIO;
    double o[6][2];
    // eixos da cena: Y aponta para o norte
    wasm_v128_store(o[0], escolhe(ruim, z, kp * ux).v); wasm_v128_store(o[1], escolhe(ruim, z, kp * uz).v); wasm_v128_store(o[2], escolhe(ruim, z, z - kp * uy).v);
    wasm_v128_store(o[3], escolhe(ruim, z, (mv * ux + rv * vx) * kv).v); wasm_v128_store(o[4], escolhe(ruim, z, (mv * uz + rv * vz) * kv).v); wasm_v128_store(o[5], escolhe(ruim, z, z - (mv * uy + rv * vy) * kv).v);
    for (int j = 0; j < 2; j++) {
      int q = i + j; if (K[NO][q] == 0) continue;
      for (int c = 0; c < 3; c++) { pos[q * 3 + c] = (float)o[c][j]; vel[q * 3 + c] = (float)o[c + 3][j]; }
      t0[q] = s;
    }
#undef k
  }
}

/** Onde todos estão agora: a mesma conta curta que a placa de vídeo faz entre dois recálculos. */
EXPORTA void orb_agora(int n, float s) {
  constexpr float MU = (float)(398600.4418 / (RAIO * RAIO * RAIO));
  for (int i = 0; i < n; i++) {
    float *p = pos + i * 3, *v = vel + i * 3, d = s - t0[i], r2 = p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
    if (r2 < 0.2f) { agoraX[i] = agoraY[i] = agoraZ[i] = 0; continue; }
    float k = 1.f - 0.5f * d * d * MU / (r2 * raizf(r2));
    agoraX[i] = p[0] * k + v[0] * d; agoraY[i] = p[1] * k + v[1] * d; agoraZ[i] = p[2] * k + v[2] * d;
  }
}
