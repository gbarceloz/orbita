// Camada 7: montagem. Move cada peça da Estação: entra, é mostrada de perto na vitrine, girando, depois freia, alinha e encaixa.
// As peças também têm mola: fogem do cursor quando estão soltas e voltam ao lugar.
#include "comum.h"

constexpr int MP = 128;
struct Peca { float centro[3], raio, vem[3], gira, t0, dur, grupo, reserva, junto[3], sobra; }; // 16 floats, preenchidos pela página; junto: lugar na vitrine, com as partes do grupo aproximadas
struct Vitrine { float centro[3], puxa, onde[3], escala, eixo[3], ativa, pose[4], entra[3], sobra; }; // uma por grupo: o ponto perto da câmera onde ele é mostrado
alignas(16) static Vitrine vt[MP]; alignas(16) static Peca pc[MP]; alignas(16) static float mat[MP * 16], desvio[MP * 3], vel[MP * 3], brilho[MP];
EXPORTA float *mon_pecas() { return &pc[0].centro[0]; }
// Ritmo: a rolagem só diz de quem é a vez; cada grupo anda no próprio tempo, então nada dá salto nem congela no meio.
constexpr float VITRINE = .4f; // onde o grupo descansa enquanto é a vez dele
alignas(16) static float prog[MP], expr[MP], clarao[MP]; static float relogio = 0;
EXPORTA float *mon_progresso() { return prog; }
EXPORTA float *mon_expresso() { return expr; }
/** vez: grupo que deve estar na vitrine (n = todos encaixados). pressa: 1 normal. salta: põe tudo no lugar sem animar. */
EXPORTA void mon_ritmo(int n, int vez, float dt, float pressa, int salta) {
  dt = lim(dt, 0, .05f); relogio += dt;
  for (int g = 0; g < n; g++) {
    float alvo = g < vez || !g ? 1 : g == vez ? VITRINE : 0, &p = prog[g];
    clarao[g] *= decai(dt * 2.4f);
    if (salta) { p = alvo; expr[g] = 0; continue; }
    // quem foi ultrapassado antes de chegar à vitrine vai direto para o lugar
    int atrasado = vez - g; bool direto = (atrasado > 0 && p < .3f) || (atrasado < 0 && p > .5f) || (atrasado != 0 && expr[g] > .5f);
    if (p <= 0) expr[g] = atrasado > 0 ? 1 : 0; else if (p >= 1) expr[g] = atrasado < -1 ? 1 : 0;
    expr[g] += ((direto ? 1.f : 0.f) - expr[g]) * (1 - decai(dt * 5));
    float v = (p < VITRINE ? .5f : .6f) * pressa; if (expr[g] > .3f) v = 1.05f * pressa;
    if (g == vez && p < VITRINE && g > 1 && expr[g] < .5f) v *= .1f + .9f * lim((prog[g - 1] - .43f) / .13f + expr[g - 1] * 2, 0, 1); // espera a anterior sair da frente
    float antes = p; p = p < alvo ? lim(p + v * dt, 0, alvo) : lim(p - v * dt, alvo, 1);
    if (antes < 1 && p >= 1) clarao[g] = 1;
  }
}
EXPORTA float *mon_vitrines() { return &vt[0].centro[0]; }
EXPORTA float *mon_saida() { return mat; } // 3 linhas da matriz + (estado, clarão, distância até o encaixe, reserva)

DENTRO float suave(float t) { t = lim(t, 0, 1); return t * t * (3 - 2 * t); }

/**
 * Põe cada peça onde o progresso do grupo manda. solta: 0..1, quanto a Estação está aberta. (o, d): linha do olhar no espaço da Estação.
 * foco: peça em inspeção ou -1.
 */
EXPORTA void mon_passo(int n, float dt, float solta, float ox, float oy, float oz, float dx, float dy, float dz, float empurra, float alcance) {
  dt = lim(dt, 0, .034f);
  for (int i = 0; i < n; i++) {
    Peca &q = pc[i]; float *m = mat + i * 16, k = prog[(int)q.grupo], *D = desvio + i * 3, *V = vel + i * 3;
    const Vitrine &z = vt[(int)q.grupo]; const float *c = q.centro, *gc = z.centro; float R = raizf(q.vem[0] * q.vem[0] + q.vem[1] * q.vem[1] + q.vem[2] * q.vem[2]) + 1e-4f;
    const float ex = suave(expr[(int)q.grupo]); if (k > VITRINE && k < 1) k = lim(k - q.t0 * (1 - k) * 2, VITRINE, 1); // as partes do grupo saem uma depois da outra
    float chega = lim(k, 0, 1), falta = 1 - suave(chega / .37f), sai = suave((chega - .43f) / .47f), w = 1 - sai;      // entra | vitrine | vai para o lugar
    float reto = 1 - suave(chega); reto *= reto;                                                                        // caminho direto, sem vitrine
    float fim = chega < 1 ? .03f * (1 - suave((chega - .9f) / .1f)) * suave((chega - .55f) * 4) : 0;                    // para a um palmo do lugar antes de encaixar
    if (k <= 0 || k >= 1 || z.ativa < .5f) { w = k >= 1 ? suave(z.puxa) : k <= 0 ? 1 : 0; falta = 0; } // puxa: a pessoa tocou numa peça já montada e ela volta para a vitrine
    w *= 1 - ex; falta *= 1 - ex; sai = 1 - w; if (k >= 1) reto = 0;
    float vai[3] = {z.onde[0] - gc[0], z.onde[1] - gc[1], z.onde[2] - gc[2]}, arco = seno1(sai * 3.14159f) * .045f;
    float lado[3] = {vai[1] * z.eixo[2] - vai[2] * z.eixo[1], vai[2] * z.eixo[0] - vai[0] * z.eixo[2], vai[0] * z.eixo[1] - vai[1] * z.eixo[0]};
    float esc = 1 + (z.escala - 1) * w, abre = 1 + .3f * (1 - suave((chega - .08f) / .3f)); // as partes do grupo se juntam na vitrine
    // giro em torno do centro do grupo: a pose que mostra o lado mais rico, mais uma volta lenta; no fim, alinhado com a Estação
    float ang = (q.gira * (.75f - 1.05f * lim(chega / .8f, 0, 1)) * .8f + .13f * seno1(relogio * .55f)) * w, s = seno1(ang), co = seno1(ang + 1.5707963f), ex_ = z.eixo[0], ey = z.eixo[1], ez = z.eixo[2];
    float qp[4] = {z.pose[0] * w, z.pose[1] * w, z.pose[2] * w, z.pose[3] * w + (1 - w)}, qn = 1 / raizf(qp[0] * qp[0] + qp[1] * qp[1] + qp[2] * qp[2] + qp[3] * qp[3] + 1e-9f);
    float ax = qp[0] * qn, ay = qp[1] * qn, az = qp[2] * qn, aw = qp[3] * qn;
    float qx = ex_ * s * aw + ax * co + ey * s * az - ez * s * ay, qy = ey * s * aw + ay * co + ez * s * ax - ex_ * s * az, qz = ez * s * aw + az * co + ex_ * s * ay - ey * s * ax, qw = co * aw - s * (ex_ * ax + ey * ay + ez * az);
    float g[9] = {1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw), 2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw), 2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)};
    for (int e = 0; e < 9; e++) g[e] *= esc;
    float rel[3], desl[3]; for (int e = 0; e < 3; e++) rel[e] = (c[e] - gc[e]) * (1 - w) + q.junto[e] * abre * w; // onde o centro da peça vai parar, menos o lugar dela
    for (int e = 0; e < 3; e++) desl[e] = gc[e] + g[e * 3] * rel[0] + g[e * 3 + 1] * rel[1] + g[e * 3 + 2] * rel[2] + vai[e] * w + lado[e] * arco + z.entra[e] * falta + q.vem[e] * (reto * ex * 1.15f + fim) - c[e];
    // estação aberta: cada peça se afasta do centro
    float ab = solta * (.16f + .05f * seno1(i * 2.4f)); desl[0] += (c[0] + 12) * ab; desl[1] += (c[1] - 1) * ab * 2.2f; desl[2] += c[2] * ab;
    // cursor: empurra a peça para longe da linha do olhar
    float px = c[0] + desl[0] + D[0] - ox, py = c[1] + desl[1] + D[1] - oy, pz = c[2] + desl[2] + D[2] - oz, t = px * dx + py * dy + pz * dz;
    float fx = px - dx * t, fy = py - dy * t, fz = pz - dz * t, d = raizf(fx * fx + fy * fy + fz * fz) + .01f, f = empurra * lim(1 - d / (alcance + q.raio * .4f), 0, 1); f = f * f * 260 * (1 - w);
    V[0] += (fx / d * f - D[0] * 34) * dt; V[1] += (fy / d * f - D[1] * 34) * dt; V[2] += (fz / d * f - D[2] * 34) * dt;
    float a = decai(dt * 6.5f); for (int e = 0; e < 3; e++) { V[e] *= a; D[e] += V[e] * dt; desl[e] += D[e]; }
    for (int l = 0; l < 3; l++) { float *f = g + l * 3; m[l * 4] = f[0]; m[l * 4 + 1] = f[1]; m[l * 4 + 2] = f[2]; m[l * 4 + 3] = c[l] + desl[l] - (f[0] * c[0] + f[1] * c[1] + f[2] * c[2]); }
    brilho[i] += (lim(clarao[(int)q.grupo], k < 1 ? .1f : 0, 1) - brilho[i]) * (1 - decai(dt * 14));
    m[12] = k <= 0 ? 0 : suave(k * (ex > .5f ? 5 : 40)); m[13] = brilho[i]; m[14] = (w + fim + falta + reto * ex) * R; m[15] = q.grupo;
  }
}
