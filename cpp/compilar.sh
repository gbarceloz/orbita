#!/bin/sh
# Compila as camadas em C++ para public/motor.wasm. Só é preciso rodar de novo quando algum .cpp mudar:
# o arquivo pronto fica no repositório, porque a hospedagem não tem compilador.
#   pip install ziglang   (traz o clang com suporte a WebAssembly)
set -e
cd "$(dirname "$0")"
CC="${CC_WASM:-python3 -m ziglang c++}"
$CC -target wasm32-freestanding -mcpu=generic+simd128+bulk_memory+nontrapping_fptoint -std=c++20 -O3 -fno-exceptions -fno-rtti -nostdlib -fvisibility=hidden \
  orbitas.cpp rede.cpp fluido.cpp poeira.cpp corpos.cpp tracos.cpp montagem.cpp -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all -Wl,-z,stack-size=65536 -o ../public/motor.wasm
ls -l ../public/motor.wasm
