// Ferramenta de preparo (roda uma vez, fora do navegador): mede quanta luz do ambiente chega a cada vértice da Estação,
// disparando 256 raios por vértice contra o próprio modelo, com uma árvore de caixas (BVH).
// Uso: oclusao entrada.bin saida.bin   (scripts/luz-da-estacao.mjs prepara a entrada a partir do .glb)
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
struct V { float x, y, z; };
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V cruz(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static V norm(V a) { return a * (1 / std::sqrt(dot(a, a) + 1e-20f)); }
struct No { V lo, hi; int esq, n; };
static std::vector<V> p, nrm; static std::vector<uint32_t> ix, tri; static std::vector<No> nos;
static V T(uint32_t t, int k) { return p[ix[t * 3 + k]]; }
static float eixo(V a, int e) { return e == 0 ? a.x : e == 1 ? a.y : a.z; }
static void montar(int no, int de, int n) {
  V lo{1e9, 1e9, 1e9}, hi{-1e9, -1e9, -1e9};
  for (int i = de; i < de + n; i++) for (int k = 0; k < 3; k++) { V q = T(tri[i], k); lo = {std::min(lo.x, q.x), std::min(lo.y, q.y), std::min(lo.z, q.z)}; hi = {std::max(hi.x, q.x), std::max(hi.y, q.y), std::max(hi.z, q.z)}; }
  nos[no] = {lo, hi, de, n}; if (n <= 4) return;
  V d = hi - lo; int e = d.x > d.y && d.x > d.z ? 0 : d.y > d.z ? 1 : 2, m = n / 2;
  auto c = [&](uint32_t t) { return eixo(T(t, 0), e) + eixo(T(t, 1), e) + eixo(T(t, 2), e); };
  std::nth_element(tri.begin() + de, tri.begin() + de + m, tri.begin() + de + n, [&](uint32_t a, uint32_t b) { return c(a) < c(b); });
  int f = nos.size(); nos.resize(f + 2); nos[no].esq = f; nos[no].n = 0; montar(f, de, m); montar(f + 1, de + m, n - m);
}
static float bate(V o, V d, float longe) { // distância até a primeira parede, ou `longe`
  int pilha[64], s = 0; pilha[s++] = 0; float t = longe; V inv{1 / d.x, 1 / d.y, 1 / d.z};
  while (s) {
    const No &n = nos[pilha[--s]];
    float a = (n.lo.x - o.x) * inv.x, b = (n.hi.x - o.x) * inv.x, c = (n.lo.y - o.y) * inv.y, e = (n.hi.y - o.y) * inv.y, f = (n.lo.z - o.z) * inv.z, g = (n.hi.z - o.z) * inv.z;
    float t0 = std::max({std::min(a, b), std::min(c, e), std::min(f, g), 0.f}), t1 = std::min({std::max(a, b), std::max(c, e), std::max(f, g), t});
    if (!(t0 <= t1)) continue;
    if (!n.n) { pilha[s++] = n.esq; pilha[s++] = n.esq + 1; continue; }
    for (int i = n.esq; i < n.esq + n.n; i++) {
      V A = T(tri[i], 0), u = T(tri[i], 1) - A, v = T(tri[i], 2) - A, h = cruz(d, v); float det = dot(u, h); if (std::fabs(det) < 1e-9f) continue;
      V w = o - A; float q = dot(w, h) / det; if (q < 0 || q > 1) continue; V r = cruz(w, u); float z = dot(d, r) / det; if (z < 0 || q + z > 1) continue;
      float k = dot(v, r) / det; if (k > 0.02f && k < t) t = k;
    }
  }
  return t;
}
int main(int c, char **a) {
  if (c < 3) return 1; FILE *f = fopen(a[1], "rb"); uint32_t nv, ni; if (!f || fread(&nv, 4, 1, f) != 1 || fread(&ni, 4, 1, f) != 1) return 1;
  p.resize(nv); nrm.resize(nv); ix.resize(ni); if (fread(p.data(), 12, nv, f) != nv || fread(nrm.data(), 12, nv, f) != nv || fread(ix.data(), 4, ni, f) != ni) return 1; fclose(f);
  tri.resize(ni / 3); for (uint32_t i = 0; i < tri.size(); i++) tri[i] = i; nos.resize(1); montar(0, 0, tri.size());
  std::vector<uint8_t> s(nv); const int N = c > 3 ? atoi(a[3]) : 256; const float LONGE = 14;
  unsigned nt = std::max(1u, std::thread::hardware_concurrency()); std::vector<std::thread> ts;
  for (unsigned h = 0; h < nt; h++) ts.emplace_back([&, h] { for (uint32_t i = h; i < nv; i += nt) {
    V n = norm(nrm[i]), t = norm(cruz(std::fabs(n.y) < .9f ? V{0, 1, 0} : V{1, 0, 0}, n)), b = cruz(n, t), o = p[i] + n * 0.03f; float luz = 0;
    for (int k = 0; k < N; k++) { float r1 = (k + .5f) / N, r2 = std::fmod(k * 0.61803399f + i * 0.7548777f, 1.f) * 6.2831853f, r = std::sqrt(r1); luz += bate(o, norm(t * (r * std::cos(r2)) + b * (r * std::sin(r2)) + n * std::sqrt(1 - r1 + 1e-4f)), LONGE) / LONGE; }
    s[i] = (uint8_t)std::lround(255 * std::min(1.f, luz / N));
  } });
  for (auto &x : ts) x.join();
  f = fopen(a[2], "wb"); fwrite(s.data(), 1, nv, f); fclose(f); double m = 0; for (auto v : s) m += v; printf("%u vertices, %u triangulos, luz media %.0f%%\n", nv, ni / 3, m / nv / 2.55);
}
