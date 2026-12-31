// Gera public/data/cidades.txt: todos os municípios brasileiros + cidades grandes do mundo.
// Fontes: kelvins/municipios-brasileiros (MIT, dados do IBGE) e GeoNames via all-the-cities (CC BY 4.0).
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cidades = require('all-the-cities');
const tz = require('@photostructure/tz-lookup');
const UF = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const PT = { London: 'Londres', 'New York City': 'Nova York', Lisbon: 'Lisboa', Tokyo: 'Tóquio', Rome: 'Roma', Milan: 'Milão', Berlin: 'Berlim', Munich: 'Munique', Vienna: 'Viena', Moscow: 'Moscou', Beijing: 'Pequim', Shanghai: 'Xangai', Cairo: 'Cairo', Athens: 'Atenas', Copenhagen: 'Copenhague', Stockholm: 'Estocolmo', Warsaw: 'Varsóvia', Prague: 'Praga', Brussels: 'Bruxelas', Amsterdam: 'Amsterdã', Zürich: 'Zurique', Geneva: 'Genebra', Seoul: 'Seul', Delhi: 'Délhi', Mumbai: 'Mumbai', Singapore: 'Singapura', 'Cape Town': 'Cidade do Cabo', 'Mexico City': 'Cidade do México', 'Buenos Aires': 'Buenos Aires', Montevideo: 'Montevidéu', Asunción: 'Assunção', Santiago: 'Santiago', Bogotá: 'Bogotá', 'Panamá': 'Cidade do Panamá', Havana: 'Havana', Philadelphia: 'Filadélfia', Dublin: 'Dublin', Edinburgh: 'Edimburgo', Istanbul: 'Istambul', Jerusalem: 'Jerusalém', Bangkok: 'Bangcoc', Jakarta: 'Jacarta', Sydney: 'Sydney', Nairobi: 'Nairóbi', Turin: 'Turim', Naples: 'Nápoles', Florence: 'Florença', Venice: 'Veneza', Marseille: 'Marselha', Sevilla: 'Sevilha', Hamburg: 'Hamburgo', Köln: 'Colônia' };
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const br = new Map();
for (const c of cidades) if (c.country === 'BR') (br.get(norm(c.name)) ?? br.set(norm(c.name), []).get(norm(c.name))).push(c);
const r = await fetch('https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/json/municipios.json');
const mun = JSON.parse((await r.text()).replace(/^\uFEFF/, ''));
const linhas = mun.map((m) => {
  const perto = (br.get(norm(m.nome)) ?? []).find((c) => Math.hypot(c.loc.coordinates[1] - m.latitude, c.loc.coordinates[0] - m.longitude) < 0.4);
  return { nome: m.nome, reg: UF[m.codigo_uf], lat: m.latitude, lon: m.longitude, fuso: m.fuso_horario, pop: Math.max(perto?.population ?? 0, m.capital ? 300_000 : 0) };
});
for (const c of cidades) {
  if (c.country === 'BR' || c.population < 100_000 || c.featureCode === 'PPLX') continue;
  const [lon, lat] = c.loc.coordinates;
  linhas.push({ nome: PT[c.name] ?? c.name, reg: c.country.toLowerCase(), lat, lon, fuso: tz(lat, lon), pop: c.population });
}
linhas.sort((a, b) => b.pop - a.pop);
const fusos = [...new Set(linhas.map((l) => l.fuso))];
await writeFile(new URL('../public/data/cidades.txt', import.meta.url),
  [fusos.join(','), ...linhas.map((l) => [l.nome, l.reg, l.lat.toFixed(2), l.lon.toFixed(2), fusos.indexOf(l.fuso), Math.round(l.pop / 1000)].join('|'))].join('\n'));
console.log(`${mun.length} municípios, ${linhas.length - mun.length} cidades do mundo, ${fusos.length} fusos`);
