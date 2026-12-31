// Base comum das camadas em C++: vetores de 2 doubles e de 4 floats sobre as instruções SIMD do WebAssembly.
// Sem biblioteca padrão: o módulo final é pequeno e não pede nada ao navegador.
#pragma once
#include <wasm_simd128.h>
#include <stdint.h>
#define EXPORTA extern "C" __attribute__((visibility("default")))
#define DENTRO static inline __attribute__((always_inline))

constexpr int MAX_SAT = 16000;

// ---------- 2 doubles
struct D2 {
  v128_t v;
  DENTRO D2 de(double x) { return {wasm_f64x2_splat(x)}; }
  DENTRO D2 ler(const double *p) { return {wasm_v128_load(p)}; }
};
DENTRO D2 operator+(D2 a, D2 b) { return {wasm_f64x2_add(a.v, b.v)}; }
DENTRO D2 operator-(D2 a, D2 b) { return {wasm_f64x2_sub(a.v, b.v)}; }
DENTRO D2 operator*(D2 a, D2 b) { return {wasm_f64x2_mul(a.v, b.v)}; }
DENTRO D2 operator/(D2 a, D2 b) { return {wasm_f64x2_div(a.v, b.v)}; }
DENTRO D2 operator+(D2 a, double b) { return a + D2::de(b); }
DENTRO D2 operator+(double a, D2 b) { return D2::de(a) + b; }
DENTRO D2 operator-(D2 a, double b) { return a - D2::de(b); }
DENTRO D2 operator*(D2 a, double b) { return a * D2::de(b); }
DENTRO D2 operator*(double a, D2 b) { return D2::de(a) * b; }
DENTRO D2 operator-(double a, D2 b) { return D2::de(a) - b; }
DENTRO D2 raiz(D2 a) { return {wasm_f64x2_sqrt(a.v)}; }
DENTRO D2 modulo(D2 a) { return {wasm_f64x2_abs(a.v)}; }
DENTRO D2 menor(D2 a, D2 b) { return {wasm_f64x2_pmin(a.v, b.v)}; }
DENTRO D2 maior(D2 a, D2 b) { return {wasm_f64x2_pmax(a.v, b.v)}; }
DENTRO D2 escolhe(v128_t m, D2 a, D2 b) { return {wasm_v128_bitselect(a.v, b.v, m)}; }

/** seno e cosseno juntos, precisão dupla (redução de Cody-Waite + polinômios do Cephes) */
DENTRO void senoCosseno(D2 x, D2 &s, D2 &c) {
  D2 k = {wasm_f64x2_nearest((x * 0.63661977236758134308).v)};
  D2 r = ((x - k * 1.57079632673412561417e+00) - k * 6.07710050630396597660e-11) - k * 2.02226624879595063154e-21;
  D2 z = r * r;
  D2 ps = D2::de(1.58962301576546568060e-10) * z - 2.50507477628578072866e-8;
  ps = ps * z + 2.75573136213857245213e-6; ps = ps * z - 1.98412698295895385996e-4; ps = ps * z + 8.33333333332211858878e-3; ps = ps * z - 1.66666666666666307295e-1;
  D2 sn = r + r * z * ps;
  D2 pc = D2::de(-1.13585365213876817300e-11) * z + 2.08757008419747316778e-9;
  pc = pc * z - 2.75573141792967388112e-7; pc = pc * z + 2.48015872888517045348e-5; pc = pc * z - 1.38888888888730564116e-3; pc = pc * z + 4.16666666666665929218e-2;
  D2 cs = 1.0 - z * 0.5 + z * z * pc;
  D2 q = k - 4.0 * D2{wasm_f64x2_floor((k * 0.25).v)};
  v128_t impar = wasm_v128_or(wasm_f64x2_eq(q.v, wasm_f64x2_splat(1)), wasm_f64x2_eq(q.v, wasm_f64x2_splat(3)));
  v128_t negS = wasm_f64x2_ge(q.v, wasm_f64x2_splat(2));
  v128_t negC = wasm_v128_or(wasm_f64x2_eq(q.v, wasm_f64x2_splat(1)), wasm_f64x2_eq(q.v, wasm_f64x2_splat(2)));
  v128_t bit = wasm_i64x2_splat((int64_t)0x8000000000000000ull);
  s = {wasm_v128_xor(wasm_v128_bitselect(cs.v, sn.v, impar), wasm_v128_and(negS, bit))};
  c = {wasm_v128_xor(wasm_v128_bitselect(sn.v, cs.v, impar), wasm_v128_and(negC, bit))};
}

// ---------- 4 floats
struct F4 {
  v128_t v;
  DENTRO F4 de(float x) { return {wasm_f32x4_splat(x)}; }
  DENTRO F4 ler(const float *p) { return {wasm_v128_load(p)}; }
  void por(float *p) const { wasm_v128_store(p, v); }
};
DENTRO F4 operator+(F4 a, F4 b) { return {wasm_f32x4_add(a.v, b.v)}; }
DENTRO F4 operator-(F4 a, F4 b) { return {wasm_f32x4_sub(a.v, b.v)}; }
DENTRO F4 operator*(F4 a, F4 b) { return {wasm_f32x4_mul(a.v, b.v)}; }
DENTRO F4 operator/(F4 a, F4 b) { return {wasm_f32x4_div(a.v, b.v)}; }
DENTRO F4 operator+(F4 a, float b) { return a + F4::de(b); }
DENTRO F4 operator-(F4 a, float b) { return a - F4::de(b); }
DENTRO F4 operator*(F4 a, float b) { return a * F4::de(b); }
DENTRO F4 raiz(F4 a) { return {wasm_f32x4_sqrt(a.v)}; }
DENTRO F4 menor(F4 a, F4 b) { return {wasm_f32x4_pmin(a.v, b.v)}; }
DENTRO F4 maior(F4 a, F4 b) { return {wasm_f32x4_pmax(a.v, b.v)}; }
/** seno aproximado (erro < 0,001): basta para ondular partículas */
DENTRO F4 seno(F4 x) {
  F4 t = x * 0.15915494f; t = t - F4{wasm_f32x4_nearest(t.v)};
  F4 y = t * 8.f - t * F4{wasm_f32x4_abs(t.v)} * 16.f;
  return y * 0.775f + y * F4{wasm_f32x4_abs(y.v)} * 0.225f;
}
DENTRO float seno1(float x) { return wasm_f32x4_extract_lane(seno(F4::de(x)).v, 0); }
DENTRO float lim(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
DENTRO float raizf(float x) { return __builtin_sqrtf(x); }
/** e^-x para x >= 0, aproximado */
DENTRO float decai(float x) { float k = 1.f + x * (1.f / 16.f); k *= k; k *= k; k *= k; k *= k; return 1.f / k; }

// posições de todos os satélites, compartilhadas entre as camadas
extern float agoraX[MAX_SAT], agoraY[MAX_SAT], agoraZ[MAX_SAT];
extern float tipoSat[MAX_SAT];
