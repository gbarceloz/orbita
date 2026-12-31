// Camada 3: fluido. Uma névoa luminosa de verdade (Navier-Stokes incompressível em grade), mexida pelo cursor e pela rolagem.
#include "comum.h"

constexpr int LM = 200, AM = 128, TOTAL = LM * AM;
static int L = 160, A = 92; // largura em múltiplos de 4, com uma célula de borda em volta
alignas(16) static float u[TOTAL], v[TOTAL], u2[TOTAL], v2[TOTAL], pr[TOTAL], dv[TOTAL], q1[TOTAL], q2[TOTAL], n1[TOTAL], n2[TOTAL], ro[TOTAL];
alignas(16) static uint16_t meia[TOTAL * 4]; // o que vai para a placa de vídeo, em 16 bits
EXPORTA uint16_t *flu_saida() { return meia; }
EXPORTA int flu_tamanho(int l, int a) {
  L = (l < LM ? l : LM) & ~3; A = a < AM ? a : AM;
  for (int i = 0; i < TOTAL; i++) u[i] = v[i] = pr[i] = q1[i] = q2[i] = 0;
  return L * 1000 + A;
}

/** Um sopro no ponto (x, y) de 0 a 1: empurra o ar e solta tinta (a = quente, b = fria). */
EXPORTA void flu_soprar(float x, float y, float fx, float fy, float raio, float a, float b) {
  float cx = x * L, cy = y * A, r = raio * A, r2 = r * r; int R = (int)(r * 2.6f) + 1;
  int y0 = (int)lim(cy - R, 1, A - 2), y1 = (int)lim(cy + R, 1, A - 2), x0 = (int)lim(cx - R, 1, L - 2), x1 = (int)lim(cx + R, 1, L - 2);
  for (int j = y0; j <= y1; j++) for (int i = x0; i <= x1; i++) {
    float dx = i - cx, dy = j - cy, k = decai((dx * dx + dy * dy) / r2); int p = j * L + i;
    u[p] += fx * k; v[p] += fy * k; q1[p] += a * k; q2[p] += b * k;
  }
}

DENTRO float ler(const float *c, int i, float a, float b, int de) { return (c[i] * (1 - a) + c[i + 1] * a) * (1 - b) + (c[i + de] * (1 - a) + c[i + de + 1] * a) * b; }

static void carregar(float dt, float somaV, float somaQ) { // cada célula olha de onde o ar veio
  for (int j = 1; j < A - 1; j++) for (int i = 1; i < L - 1; i++) {
    int p = j * L + i; float x = lim(i - u[p] * dt, 0.5f, L - 1.6f), y = lim(j - v[p] * dt, 0.5f, A - 1.6f);
    int X = (int)x, Y = (int)y, o = Y * L + X; float a = x - X, b = y - Y;
    u2[p] = ler(u, o, a, b, L) * somaV; v2[p] = ler(v, o, a, b, L) * somaV;
    n1[p] = ler(q1, o, a, b, L) * somaQ; n2[p] = ler(q2, o, a, b, L) * somaQ;
  }
  for (int j = 1; j < A - 1; j++) for (int i = 1; i < L - 1; i++) { int p = j * L + i; u[p] = u2[p]; v[p] = v2[p]; q1[p] = n1[p]; q2[p] = n2[p]; }
}

static void redemoinhos(float dt, float forca) { // devolve os giros pequenos que a grade apaga
  for (int j = 1; j < A - 1; j++) for (int i = 1; i < L - 1; i++) { int p = j * L + i; ro[p] = (v[p + 1] - v[p - 1] - u[p + L] + u[p - L]) * 0.5f; }
  for (int j = 2; j < A - 2; j++) for (int i = 2; i < L - 2; i++) {
    int p = j * L + i; auto m = [&](int o) { return __builtin_fabsf(ro[o]); };
    float gx = (m(p + 1) - m(p - 1)) * 0.5f, gy = (m(p + L) - m(p - L)) * 0.5f, n = 1.f / (raizf(gx * gx + gy * gy) + 1e-4f);
    u[p] += gy * n * ro[p] * forca * dt; v[p] -= gx * n * ro[p] * forca * dt;
  }
}

static void conservar(int voltas) { // o ar não se acumula: resolve a pressão e desconta o gradiente
  for (int j = 1; j < A - 1; j++) for (int i = 1; i < L - 1; i++) { int p = j * L + i; dv[p] = (u[p + 1] - u[p - 1] + v[p + L] - v[p - L]) * 0.5f; }
  for (int n = 0; n < voltas; n++) {
    float *de = n & 1 ? u2 : pr, *para = n & 1 ? pr : u2;
    for (int j = 1; j < A - 1; j++) {
      int i = 1, l = j * L;
      for (; i + 4 <= L - 1; i += 4) {
        float *c = de + l + i;
        ((F4::ler(c - 1) + F4::ler(c + 1) + F4::ler(c - L) + F4::ler(c + L) - F4::ler(dv + l + i)) * 0.25f).por(para + l + i);
      }
      for (; i < L - 1; i++) { float *c = de + l + i; para[l + i] = (c[-1] + c[1] + c[-L] + c[L] - dv[l + i]) * 0.25f; }
      para[l] = para[l + 1]; para[l + L - 1] = para[l + L - 2];
    }
    for (int i = 0; i < L; i++) { para[i] = para[L + i]; para[(A - 1) * L + i] = para[(A - 2) * L + i]; }
  }
  for (int j = 1; j < A - 1; j++) for (int i = 1; i < L - 1; i++) { int p = j * L + i; u[p] -= (pr[p + 1] - pr[p - 1]) * 0.5f; v[p] -= (pr[p + L] - pr[p - L]) * 0.5f; }
}

DENTRO uint16_t paraMeia(float f) { // float de 32 → 16 bits
  union { float f; uint32_t i; } c = {f}; uint32_t s = (c.i >> 16) & 0x8000; int e = (int)((c.i >> 23) & 255) - 112;
  if (e <= 0) return (uint16_t)s; if (e > 30) return (uint16_t)(s | 0x7bff);
  return (uint16_t)(s | (e << 10) | ((c.i >> 13) & 1023));
}

EXPORTA float flu_passo(float dt, float some, float giro) {
  dt = lim(dt, 0, 0.034f);
  if (giro > 0) redemoinhos(dt * 60, giro);
  conservar(16);
  carregar(dt * 60, decai(dt * 0.55f), decai(dt * some));
  float energia = 0;
  for (int p = 0; p < L * A; p++) { uint16_t *o = meia + p * 4; o[0] = paraMeia(q1[p]); o[1] = paraMeia(q2[p]); o[2] = paraMeia(u[p]); o[3] = paraMeia(v[p]); energia += q1[p] + q2[p]; }
  return energia / (L * A);
}
