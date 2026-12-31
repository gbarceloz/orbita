// Camada 5: corpos. A bola (gravidade, arrasto, efeito e quique) e os confetes do gol.
#include "comum.h"

alignas(16) static float bola[12]; // x y z  vx vy vz  giro  quicou
EXPORTA float *cor_bola() { return bola; }

/** Chuta de onde a bola está até (x, z), chegando em `dur` segundos, com efeito `giro` (curva para o lado). */
EXPORTA void cor_chutar(float x, float z, float dur, float giro) {
  const float g = 9.81f; float bx = bola[0], by = bola[1], bz = bola[2];
  // acerta a mira por tentativa: simula o voo inteiro e corrige a velocidade pelo erro
  float vx = (x - bx) / dur, vz = (z - bz) / dur, vy = 0.5f * g * dur;
  for (int n = 0; n < 9; n++) {
    float p[3] = {bx, by, bz}, v[3] = {vx, vy, vz}; const float h = dur / 90;
    for (int i = 0; i < 90; i++) {
      float r = raizf(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), a = 0.0045f * r;
      float fx = -a * v[0] - giro * v[2], fy = -g - a * v[1], fz = -a * v[2] + giro * v[0];
      v[0] += fx * h; v[1] += fy * h; v[2] += fz * h; p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
    }
    vx += (x - p[0]) / dur * 0.9f; vz += (z - p[2]) / dur * 0.9f; vy += (0.25f - p[1]) / dur * 0.9f;
  }
  bola[3] = vx; bola[4] = vy; bola[5] = vz; bola[6] = giro; bola[7] = 0;
}

EXPORTA void cor_voar(float dt) {
  int n = (int)(dt / 0.004f) + 1; float h = dt / n;
  for (int i = 0; i < n; i++) {
    float *p = bola, *v = bola + 3, r = raizf(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), a = 0.0045f * r, s = bola[6];
    float fx = -a * v[0] - s * v[2], fy = -9.81f - a * v[1], fz = -a * v[2] + s * v[0];
    v[0] += fx * h; v[1] += fy * h; v[2] += fz * h; p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
    if (p[1] < 0.22f) { p[1] = 0.22f; if (v[1] < 0) { v[1] *= -0.58f; v[0] *= 0.78f; v[2] *= 0.78f; bola[6] *= 0.3f; bola[7] += 1; if (v[1] < 0.8f) v[1] = 0; } }
    // rede: a bola que entra para lá dentro
    float az = __builtin_fabsf(p[2]), ax = __builtin_fabsf(p[0]);
    if (az > 54.2f && az < 55.4f && ax < 3.7f && p[1] < 2.5f && v[2] * p[2] > 0) { v[2] *= -0.08f; v[0] *= 0.3f; }
  }
}

constexpr int MAX_C = 2400;
alignas(16) static float c[MAX_C * 8]; // x y z giro  vx vy vz idade
EXPORTA float *cor_confetes() { return c; }
static uint32_t s = 88172645u;
DENTRO float acaso() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s & 0xffffff) / 16777216.f; }
EXPORTA void cor_festejar(int n, float x, float y, float z, float forca) {
  for (int i = 0; i < n; i++) { float *o = c + i * 8, a = acaso() * 6.2832f, r = acaso(); r = raizf(r) * forca; o[0] = x; o[1] = y; o[2] = z; o[3] = a; o[4] = seno1(a) * r; o[5] = forca * (0.7f + acaso() * 1.1f); o[6] = seno1(a + 1.5708f) * r; o[7] = 0.0001f; }
}
EXPORTA int cor_confetar(int n, float dt, float chao) {
  int vivos = 0; float f = decai(dt * 1.9f);
  for (int i = 0; i < n; i++) {
    float *o = c + i * 8; if (o[7] <= 0) continue; o[7] += dt; if (o[7] > 5.5f) { o[7] = 0; continue; }
    vivos++; o[3] += dt * (3 + (i & 7)); o[4] = o[4] * f + seno1(o[3] * 1.3f) * dt * 6; o[5] = (o[5] - 9.81f * dt) * f; o[6] = o[6] * f + seno1(o[3] * 0.9f + 2) * dt * 6;
    o[0] += o[4] * dt; o[1] += o[5] * dt; o[2] += o[6] * dt; if (o[1] < chao) { o[1] = chao; o[4] = o[6] = o[5] = 0; }
  }
  return vivos;
}
