// Camada 2: vizinhança. Acha, entre milhares de satélites, quais estão perto uns dos outros e qual está sob o cursor.
#include "comum.h"

constexpr int LADO = 48, CELULAS = LADO * LADO * LADO, MAX_LIG = 6000;
static int inicio[CELULAS + 1]; static int ordem[MAX_SAT]; static int celula[MAX_SAT]; static int dentro[MAX_SAT];
alignas(16) static float saida[MAX_LIG * 8]; // x y z força, nas duas pontas
EXPORTA float *rede_saida() { return saida; }

/**
 * Liga satélites do tipo `tipo` a menos de `alcance` um do outro, só em volta da direção (fx,fy,fz).
 * A força da ligação cai com a distância: nada aparece nem some de repente.
 */
EXPORTA int rede_ligar(int n, float tipo, float fx, float fy, float fz, float abertura, float alcance) {
  const float meio = 1.32f, passo = 2 * meio / LADO; int raio = (int)(alcance / passo) + 1, m = 0, total = 0;
  for (int i = 0; i <= CELULAS; i++) inicio[i] = 0;
  float cosAb = 1.f - abertura * abertura * 0.5f;
  for (int i = 0; i < n; i++) {
    if (tipoSat[i] != tipo) continue;
    float x = agoraX[i], y = agoraY[i], z = agoraZ[i], r2 = x * x + y * y + z * z;
    if (r2 < 0.5f || r2 > meio * meio) continue;
    if ((x * fx + y * fy + z * fz) < cosAb * raizf(r2)) continue;
    int c = ((int)((x + meio) / passo) * LADO + (int)((y + meio) / passo)) * LADO + (int)((z + meio) / passo);
    dentro[m] = i; celula[m++] = c; inicio[c + 1]++;
  }
  for (int i = 0; i < CELULAS; i++) inicio[i + 1] += inicio[i];
  static int cheio[CELULAS]; for (int i = 0; i < CELULAS; i++) cheio[i] = inicio[i];
  for (int j = 0; j < m; j++) ordem[cheio[celula[j]]++] = dentro[j];
  const float a2 = alcance * alcance;
  auto forca = [&](int i) { float r = raizf(agoraX[i] * agoraX[i] + agoraY[i] * agoraY[i] + agoraZ[i] * agoraZ[i]); float c = (agoraX[i] * fx + agoraY[i] * fy + agoraZ[i] * fz) / r; float k = lim((c - cosAb) / (1.f - cosAb), 0, 1); return k * k * (3 - 2 * k); };
  for (int j = 0; j < m; j++) {
    int i = dentro[j], c = celula[j], cx = c / (LADO * LADO), cy = (c / LADO) % LADO, cz = c % LADO, feitas = 0; float fi = forca(i);
    for (int x = cx - raio; x <= cx + raio; x++) for (int y = cy - raio; y <= cy + raio; y++) for (int z = cz - raio; z <= cz + raio; z++) {
      if (x < 0 || y < 0 || z < 0 || x >= LADO || y >= LADO || z >= LADO) continue;
      int q = (x * LADO + y) * LADO + z;
      for (int w = inicio[q]; w < inicio[q + 1]; w++) {
        int o = ordem[w]; if (o <= i) continue;
        float dx = agoraX[i] - agoraX[o], dy = agoraY[i] - agoraY[o], dz = agoraZ[i] - agoraZ[o], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > a2 || d2 < 1e-7f || total >= MAX_LIG || feitas > 7) continue;
        float k = 1.f - raizf(d2) / alcance; k = k * k * (3 - 2 * k) ;
        float *s = saida + total++ * 8; feitas++;
        s[0] = agoraX[i]; s[1] = agoraY[i]; s[2] = agoraZ[i]; s[3] = k * fi; s[4] = agoraX[o]; s[5] = agoraY[o]; s[6] = agoraZ[o]; s[7] = k * forca(o);
      }
    }
  }
  return total;
}

alignas(16) static float mat[16], olho[4], ligados[8];
EXPORTA float *rede_matriz() { return mat; }
EXPORTA float *rede_olho() { return olho; }
EXPORTA float *rede_ligados() { return ligados; }
/** O satélite mais perto do ponto (x, y) da tela, em pixels, desde que a Terra não esteja na frente. */
EXPORTA int rede_achar(int n, float x, float y, float larg, float alt, float raio) {
  int melhor = -1; float d2 = raio * raio;
  for (int i = 0; i < n; i++) {
    if (ligados[(int)tipoSat[i]] < 0.5f) continue;
    float X = agoraX[i], Y = agoraY[i], Z = agoraZ[i]; if (X == 0 && Y == 0) continue;
    float w = mat[3] * X + mat[7] * Y + mat[11] * Z + mat[15]; if (w <= 0) continue;
    float sx = ((mat[0] * X + mat[4] * Y + mat[8] * Z + mat[12]) / w + 1) * 0.5f * larg, sy = (1 - (mat[1] * X + mat[5] * Y + mat[9] * Z + mat[13]) / w) * 0.5f * alt;
    float e = (sx - x) * (sx - x) + (sy - y) * (sy - y); if (e >= d2) continue;
    float dx = X - olho[0], dy = Y - olho[1], dz = Z - olho[2], L = raizf(dx * dx + dy * dy + dz * dz); dx /= L; dy /= L; dz /= L;
    float b = olho[0] * dx + olho[1] * dy + olho[2] * dz, q = b * b - (olho[0] * olho[0] + olho[1] * olho[1] + olho[2] * olho[2] - 1);
    if (q > 0) { float h = -b - raizf(q); if (h > 0 && h < L - 0.002f) continue; }
    d2 = e; melhor = i;
  }
  return melhor;
}
