// Camada 4: partículas. Milhares de grãos com inércia que formam palavras e objetos, fogem do cursor e voltam.
#include "comum.h"

constexpr int MAX_P = 60000;
alignas(16) static float x[MAX_P], y[MAX_P], z[MAX_P], vx[MAX_P], vy[MAX_P], vz[MAX_P], ax[MAX_P], ay[MAX_P], az[MAX_P], jeito[MAX_P];
alignas(16) static float saida[MAX_P * 4]; // x y z rapidez
EXPORTA float *poe_saida() { return saida; }
EXPORTA float *poe_alvo(int e) { return e == 0 ? ax : e == 1 ? ay : az; }
EXPORTA float *poe_jeito() { return jeito; }
static uint32_t semente = 2463534242u;
DENTRO float acaso() { semente ^= semente << 13; semente ^= semente >> 17; semente ^= semente << 5; return (semente & 0xffffff) / 16777216.f; }

EXPORTA void poe_nascer(int n) {
  for (int i = 0; i < n; i++) { float a = acaso() * 6.2832f, r = 1.6f + acaso() * 1.6f; x[i] = r * seno1(a + 1.5708f); y[i] = r * seno1(a) * 0.6f; z[i] = acaso() - 0.5f; vx[i] = vy[i] = vz[i] = 0; jeito[i] = acaso(); }
}

/** Espalha tudo a partir de um ponto. */
EXPORTA void poe_estourar(int n, float cx, float cy, float forca) {
  for (int i = 0; i < n; i++) { float dx = x[i] - cx, dy = y[i] - cy, d = raizf(dx * dx + dy * dy) + 0.05f, k = forca * (0.35f + acaso()) / (0.35f + d); vx[i] += dx / d * k; vy[i] += dy / d * k; vz[i] += (acaso() - 0.5f) * k; }
}

/**
 * Um passo. junta = 0 solto, 1 formado; giro = rotação da forma em torno do eixo vertical;
 * (mx, my) cursor, (mvx, mvy) velocidade dele, raio do empurrão.
 */
EXPORTA void poe_passo(int n, float dt, float t, float junta, float giro, float mx, float my, float mvx, float mvy, float raio) {
  dt = lim(dt, 0, 0.034f);
  const float mola = 26.f * junta * junta, freio = decai(dt * (1.1f + 4.2f * junta)), cg = seno1(giro + 1.5708f), sg = seno1(giro), r2 = raio * raio;
  const F4 DT = F4::de(dt), M = F4::de(mola), zero = F4::de(0), MX = F4::de(mx), MY = F4::de(my);
  for (int i = 0; i < n; i += 4) {
    F4 X = F4::ler(x + i), Y = F4::ler(y + i), Z = F4::ler(z + i), VX = F4::ler(vx + i), VY = F4::ler(vy + i), VZ = F4::ler(vz + i), J = F4::ler(jeito + i);
    F4 a = F4::ler(ax + i), c = F4::ler(az + i), TX = a * cg + c * sg, TY = F4::ler(ay + i), TZ = c * cg - a * sg;
    F4 m = M * (J * 0.9f + 0.55f); // cada grão responde no seu tempo
    F4 FX = (TX - X) * m, FY = (TY - Y) * m, FZ = (TZ - Z) * m;
    // correnteza: ondas cruzadas, sem divergência
    F4 f = F4::de(0.10f + (1 - junta) * 0.55f), fase = F4::de(t * 0.6f) + J * 2.4f;
    FX = FX + seno(Y * 3.1f + fase) * f + seno(Y * 7.7f - fase * 1.7f) * f * 0.5f; FY = FY + seno(X * 2.7f - fase * 1.2f) * f + seno(X * 8.3f + fase) * f * 0.5f; FZ = FZ + seno(X * 2.f + Y * 3.f + fase) * f;
    // cursor: empurra para fora e arrasta junto
    F4 dx = X - MX, dy = Y - MY, d2 = dx * dx + dy * dy, k = maior(zero, F4::de(1) - d2 * (1.f / r2)); k = k * k;
    F4 inv = F4::de(1) / raiz(d2 + 0.0004f);
    F4 emp = k * (J * 22.f + 16.f);
    FX = FX + dx * inv * emp - dy * inv * k * 7.f + F4::de(mvx) * k * 5.f; FY = FY + dy * inv * emp + dx * inv * k * 7.f + F4::de(mvy) * k * 5.f; FZ = FZ + k * (J - 0.5f) * 26.f;
    VX = (VX + FX * DT) * freio; VY = (VY + FY * DT) * freio; VZ = (VZ + FZ * DT) * freio;
    X = X + VX * DT; Y = Y + VY * DT; Z = Z + VZ * DT;
    X.por(x + i); Y.por(y + i); Z.por(z + i); VX.por(vx + i); VY.por(vy + i); VZ.por(vz + i);
    F4 S = raiz(VX * VX + VY * VY + VZ * VZ);
    v128_t ab = wasm_i32x4_shuffle(X.v, Y.v, 0, 4, 1, 5), cd = wasm_i32x4_shuffle(Z.v, S.v, 0, 4, 1, 5), ef = wasm_i32x4_shuffle(X.v, Y.v, 2, 6, 3, 7), gh = wasm_i32x4_shuffle(Z.v, S.v, 2, 6, 3, 7);
    float *o = saida + i * 4;
    wasm_v128_store(o, wasm_i64x2_shuffle(ab, cd, 0, 2)); wasm_v128_store(o + 4, wasm_i64x2_shuffle(ab, cd, 1, 3)); wasm_v128_store(o + 8, wasm_i64x2_shuffle(ef, gh, 0, 2)); wasm_v128_store(o + 12, wasm_i64x2_shuffle(ef, gh, 1, 3));
  }
}
