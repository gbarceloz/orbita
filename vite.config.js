import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// a prévia local usa os mesmos cabeçalhos de segurança da hospedagem
const { headers } = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url)));
const seguranca = Object.fromEntries(headers[0].headers.map((h) => [h.key, h.value]));

// O satellite.js traz uma versão em WASM que esta página não usa e que não cabe no empacotador.
const semWasm = {
  name: 'sem-wasm',
  enforce: 'pre',
  resolveId(id, de) { if (id === './wasm/index.js' && de?.includes('satellite.js')) return '\0vazio'; },
  load(id) { if (id === '\0vazio') return 'export {};'; },
};

export default defineConfig({
  base: './',
  plugins: [semWasm],
  preview: { headers: seguranca },
  optimizeDeps: { exclude: ['satellite.js'] },
  build: { target: 'es2022', assetsInlineLimit: 0, // fontes embutidas em data: seriam barradas pelos cabeçalhos
    chunkSizeWarningLimit: 900 },
});
