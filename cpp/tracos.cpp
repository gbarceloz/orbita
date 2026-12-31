// Camada 6: traços. Lê a malha de uma peça e devolve o desenho técnico dela: só as quinas de verdade,
// emendadas em linhas compridas, com a distância percorrida em cada ponto, para o desenho se traçar sozinho.
#include "comum.h"

constexpr int MV = 65536, MI = 400000, ME = 1 << 19, MS = 120000;
alignas(16) static float p[MV * 3]; static uint16_t ind[MI];
static int solda[MV], tabela[ME], prox[MV]; // vértices soldados
struct Aresta { int a, b; float n1[3], n2[3]; int faces; };
static Aresta ar[ME / 2]; static int hash[ME], nAr;
static int primeira[MV], elo[2][ME / 2]; static uint8_t usada[ME / 2], forte[ME / 2];
alignas(16) static float saida[MS * 12]; // por ponta: x y z  s  comprimento  sorte   (duas pontas por traço)
static float nor[MS * 3];
EXPORTA float *tra_pontos() { return p; }
EXPORTA uint16_t *tra_indices() { return ind; }
EXPORTA float *tra_saida() { return saida; }
EXPORTA float *tra_normais() { return nor; }
EXPORTA int tra_limite() { return MI; }

DENTRO uint32_t mistura(uint32_t h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ (h >> 16); }

static int achar(int a, int b) {
  if (a > b) { int t = a; a = b; b = t; }
  uint32_t h = mistura((uint32_t)a * 73856093u ^ (uint32_t)b * 19349663u) & (ME - 1);
  while (hash[h]) { Aresta &e = ar[hash[h] - 1]; if (e.a == a && e.b == b) return hash[h] - 1; h = (h + 1) & (ME - 1); }
  if (nAr >= ME / 2) return -1;
  hash[h] = nAr + 1; ar[nAr] = {a, b, {0, 0, 0}, {0, 0, 0}, 0}; return nAr++;
}

/** Devolve quantos traços a peça tem. `quina` = cosseno do ângulo a partir do qual duas faces formam quina. */
EXPORTA int tra_extrair(int nv, int ni, float quina, float minimo) {
  for (int i = 0; i < ME; i++) tabela[i] = hash[i] = 0;
  nAr = 0;
  for (int i = 0; i < nv; i++) { // vértices no mesmo lugar viram um só
    int x = (int)__builtin_floorf(p[i * 3] * 500 + .5f), y = (int)__builtin_floorf(p[i * 3 + 1] * 500 + .5f), z = (int)__builtin_floorf(p[i * 3 + 2] * 500 + .5f);
    uint32_t h = mistura((uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u ^ (uint32_t)z * 83492791u) & (ME - 1); solda[i] = i;
    while (tabela[h]) {
      int o = tabela[h] - 1; float dx = p[o * 3] - p[i * 3], dy = p[o * 3 + 1] - p[i * 3 + 1], dz = p[o * 3 + 2] - p[i * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < 9e-6f) { solda[i] = o; break; }
      h = (h + 1) & (ME - 1);
    }
    if (solda[i] == i) tabela[h] = i + 1;
  }
  for (int t = 0; t + 2 < ni; t += 3) {
    int v[3] = {solda[ind[t]], solda[ind[t + 1]], solda[ind[t + 2]]}; if (v[0] == v[1] || v[1] == v[2] || v[0] == v[2]) continue;
    float *A = p + v[0] * 3, *B = p + v[1] * 3, *C = p + v[2] * 3, u[3], w[3], n[3];
    for (int k = 0; k < 3; k++) { u[k] = B[k] - A[k]; w[k] = C[k] - A[k]; }
    n[0] = u[1] * w[2] - u[2] * w[1]; n[1] = u[2] * w[0] - u[0] * w[2]; n[2] = u[0] * w[1] - u[1] * w[0];
    float l = raizf(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); if (l < 1e-9f) continue; for (int k = 0; k < 3; k++) n[k] /= l;
    for (int k = 0; k < 3; k++) {
      int e = achar(v[k], v[(k + 1) % 3]); if (e < 0) return -1; Aresta &q = ar[e];
      if (!q.faces) for (int j = 0; j < 3; j++) q.n1[j] = q.n2[j] = n[j];
      else { float d = q.n1[0] * n[0] + q.n1[1] * n[1] + q.n1[2] * n[2], d0 = q.n1[0] * q.n2[0] + q.n1[1] * q.n2[1] + q.n1[2] * q.n2[2]; if (q.faces == 1 || d < d0) for (int j = 0; j < 3; j++) q.n2[j] = n[j]; }
      q.faces++;
    }
  }
  for (int i = 0; i < nv; i++) primeira[i] = -1;
  auto comprimento = [&](int e) { float *A = p + ar[e].a * 3, *B = p + ar[e].b * 3, x = A[0] - B[0], y = A[1] - B[1], z = A[2] - B[2]; return raizf(x * x + y * y + z * z); };
  for (int e = 0; e < nAr; e++) {
    Aresta &q = ar[e]; float d = q.n1[0] * q.n2[0] + q.n1[1] * q.n2[1] + q.n1[2] * q.n2[2];
    forte[e] = q.faces == 1 || d < quina; usada[e] = 0;
    if (forte[e]) { elo[0][e] = primeira[q.a]; primeira[q.a] = e * 2; elo[1][e] = primeira[q.b]; primeira[q.b] = e * 2 + 1; }
  }
  int total = 0; static int fila[ME / 2]; static uint8_t sentido[ME / 2];
  for (int s = 0; s < nAr; s++) {
    if (!forte[s] || usada[s]) continue;
    int n = 0, e = s, lado = 0; float L = 0;
    // segue em frente enquanto a linha não dobra
    while (e >= 0 && n < ME / 2) {
      usada[e] = 1; fila[n] = e; sentido[n++] = (uint8_t)lado; L += comprimento(e);
      int de = lado ? ar[e].b : ar[e].a, ate = lado ? ar[e].a : ar[e].b, melhor = -1, ml = 0; float md = .82f, *A = p + de * 3, *B = p + ate * 3, c = comprimento(e);
      for (int m = primeira[ate]; m >= 0; m = elo[m & 1][m >> 1]) {
        int f = m >> 1; if (usada[f]) continue; int o = (m & 1) ? ar[f].a : ar[f].b; float *C = p + o * 3, cf = comprimento(f); if (cf < 1e-5f) continue;
        float k = ((B[0] - A[0]) * (C[0] - B[0]) + (B[1] - A[1]) * (C[1] - B[1]) + (B[2] - A[2]) * (C[2] - B[2])) / (c * cf); if (k > md) { md = k; melhor = f; ml = m & 1; }
      }
      e = melhor; lado = ml;
    }
    if (L < minimo) continue;
    float sorte = (mistura((uint32_t)s * 2654435761u) & 0xffff) / 65535.f, acc = 0;
    for (int i = 0; i < n && total < MS / 2; i++) {
      Aresta &q = ar[fila[i]]; int a = sentido[i] ? q.b : q.a, b = sentido[i] ? q.a : q.b; float *o = saida + total * 12, l = comprimento(fila[i]);
      for (int k = 0; k < 3; k++) { o[k] = p[a * 3 + k]; o[6 + k] = p[b * 3 + k]; nor[total * 3 + k] = (q.n1[k] + q.n2[k]) * .5f; }
      o[3] = acc; acc += l; o[9] = acc; o[4] = o[10] = L; o[5] = o[11] = sorte; total++;
    }
  }
  return total;
}
