import './style.css';
import { preverPassagens, criarSatrec, epocaTle, direcao, olhar } from './passagens.js';
import { GRUPOS, carregarGrupo, carregarLocal, ehIss, maisNovo } from './dados.js';
import { carregarCidades, buscarLocal, buscarNaRede, juntar, regiao, maisProxima, peloFuso } from './cidades.js';
import { Globo, TIPOS, CORES } from './globo.js';
import { Ceu } from './ceu.js';

const $ = (id) => document.getElementById(id);
const embutida = window.self !== window.top; // dentro de outra página, baixar arquivo e localização são bloqueados
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const DIA = 86_400_000;

// ---------- tempo da simulação
const relogio = {
  vel: 1, real: Date.now(), sim: Date.now(),
  agora() { return this.vel === 1 && this.vivo ? Date.now() : this.sim + (Date.now() - this.real) * this.vel; },
  ajustar(vel, para) { const s = para ?? this.agora(); this.real = Date.now(); this.sim = s; this.vel = vel; this.vivo = false; botoesVel(); },
  aoVivo() { this.vel = 1; this.vivo = true; botoesVel(); },
  vivo: true,
};

let cidade = null, iss = null, issRec = null, passagens = [], sel = null, nuvens = null, globo = null;
const ceu = new Ceu($('trajeto'));

// ---------- textos de data no fuso da cidade
const fmt = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: cidade.fuso, ...o });
const hora = (t) => fmt({ hour: '2-digit', minute: '2-digit' }).format(t);
const horaSeg = (t) => fmt({ hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(t);
const chaveDia = (t) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
function dia(t) {
  const k = chaveDia(t);
  if (k === chaveDia(Date.now())) return 'hoje';
  if (k === chaveDia(Date.now() + DIA)) return 'amanhã';
  return fmt({ weekday: 'long', day: 'numeric', month: 'short' }).format(t).replace('-feira', '').replace('.', '');
}
const maiuscula = (s) => s[0].toUpperCase() + s.slice(1);
function duracao(ms) {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), r = s % 60;
  return m ? (r >= 10 ? `${m} min ${r} s` : `${m} min`) : `${s} s`;
}
function falta(ms) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'menos de um minuto';
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `${Math.floor(m / 1440)} dias`;
}
const plural = (n, um, varios) => (n === 1 ? um : varios);
function brilho(mag) {
  if (mag <= -3.3) return 'Quase como Vênus';
  if (mag <= -1.5) return 'Mais que qualquer estrela';
  if (mag <= 0.5) return 'Como as estrelas mais fortes';
  return 'Fraco';
}
const altoNoCeu = (a) => (a >= 75 ? 'passa quase em cima da sua cabeça' : a >= 40 ? `sobe bem, até ${Math.round(a)}°` : `sobe só até ${Math.round(a)}° (${Math.round(a / 10)} ${plural(Math.round(a / 10), 'punho', 'punhos')} acima do horizonte, com o braço esticado)`);

const no = (tag, at = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v === true ? e.setAttribute(k, '') : v !== false && v != null && e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f != null));
  return e;
};

// ---------- passagens
function calcular() {
  if (!cidade || !issRec) return;
  const guardar = sel?.culmina;
  passagens = preverPassagens(issRec, cidade, Date.now(), 10);
  const visiveis = passagens.filter((p) => p.visivel && p.visivel.fim.t > Date.now());
  sel = passagens.find((p) => guardar && Math.abs(p.culmina - guardar) < 600_000) ?? visiveis[0] ?? passagens[0] ?? null;
  responder(visiveis);
  tabela();
  mostrarSel();
}

function responder(visiveis) {
  const r = $('resposta');
  const p = visiveis[0];
  if (!p) {
    let depois = null;
    for (const q of preverPassagens(issRec, cidade, Date.now() + 10 * DIA, 25)) if (q.visivel) { depois = q; break; }
    r.replaceChildren(
      no('p', { class: 'quando' }, `Nada à vista em ${cidade.nome} por 10 dias`),
      no('p', {}, `A Estação passa ${passagens.length} ${plural(passagens.length, 'vez', 'vezes')} nesse período, mas sempre de dia ou dentro da sombra da Terra. `,
        depois ? `As próximas noites boas devem começar por volta de ${fmt({ day: 'numeric', month: 'long' }).format(depois.visivel.inicio.t)}.` : 'Volte em algumas semanas: as noites boas vêm em ciclos.'),
    );
    return;
  }
  const v = p.visivel, agora = Date.now(), passando = v.inicio.t <= agora;
  r.replaceChildren(
    no('p', {}, passando ? `Está passando agora em ${cidade.nome}` : `Próxima chance em ${cidade.nome}`),
    no('p', { class: 'quando' }, `${maiuscula(dia(v.inicio.t))}, ${hora(v.inicio.t)}`),
    no('p', {}, `Olhe para o ${direcao(v.inicio.az)}. Ela ${altoNoCeu(v.pico.alt)} e some ${duracao(v.fim.t - v.inicio.t)} depois, a ${direcao(v.fim.az)}.`),
    no('p', { class: 'falta', id: 'falta' }, passando ? 'Corra para fora.' : `Faltam ${falta(v.inicio.t - agora)}.`),
  );
}

function nuvensEm(t) {
  if (!nuvens) return null;
  const i = Math.round((t / 1000 - nuvens.time[0]) / 3600);
  const c = nuvens.cloud_cover[i];
  return c == null ? null : c;
}
const textoNuvens = (c) => (c == null ? 'Sem previsão' : `${c <= 25 ? 'Céu limpo' : c <= 60 ? 'Algumas nuvens' : 'Muito nublado'}, ${c}%`);

function tabela() {
  const todas = $('todas').checked;
  $('t-lista').textContent = `Próximos 10 dias em ${cidade.nome}`;
  const lista = passagens.filter((p) => todas || p.visivel);
  const caixa = $('tabela');
  if (!lista.length) {
    caixa.replaceChildren(no('p', { class: 'vazio' }, 'Nenhuma passagem visível neste período. Marque a opção acima para ver as que acontecem de dia ou na sombra.'));
    return;
  }
  const titulos = ['Quando', 'De onde vem, para onde vai', 'Altura no céu', 'Duração', 'Brilho', 'Nuvens'];
  const corpo = lista.map((p) => {
    const v = p.visivel, t = v?.inicio.t ?? p.culmina, alt = v?.pico.alt ?? p.alturaMaxima;
    const botao = no('button', { type: 'button', class: 'linha', 'aria-pressed': String(p === sel), onclick: () => { sel = p; tabela(); mostrarSel(); document.querySelector('.lista .linha[aria-pressed=true]')?.focus({ preventScroll: true }); $('passagens').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } },
      no('b', {}, hora(t)), ` ${dia(t)}`);
    const cel = (rot, ...f) => no('td', { 'data-l': rot }, ...f);
    const barra = no('span', { class: 'altura', 'aria-hidden': 'true' }, no('i', { style: `width:${Math.round((alt / 90) * 100)}%` }));
    return no('tr', { class: [p === sel && 'atual', !v && 'apagada'].filter(Boolean).join(' ') },
      no('th', { scope: 'row' }, botao),
      cel(titulos[1], v ? `${maiuscula(direcao(v.inicio.az))} para ${direcao(v.fim.az)}` : `${maiuscula(direcao(p.pontos[0].az))} para ${direcao(p.pontos.at(-1).az)}`),
      cel(titulos[2], barra, `${Math.round(alt)}°`),
      cel(titulos[3], duracao(v ? v.fim.t - v.inicio.t : p.poe - p.nasce)),
      cel(titulos[4], v ? brilho(v.mag) : p.motivo === 'dia' ? 'Não aparece: é dia' : 'Não aparece: está na sombra'),
      cel(titulos[5], v ? textoNuvens(nuvensEm(t)) : '–'));
  });
  caixa.replaceChildren(no('table', {},
    no('thead', {}, no('tr', {}, ...titulos.map((s) => no('th', { scope: 'col' }, s)))),
    no('tbody', {}, ...corpo)));
}

function mostrarSel() {
  $('acoes').hidden = !sel;
  if (!sel) { $('descricao').textContent = ''; ceu.mostrar(null); return; }
  const v = sel.visivel;
  if (v) {
    const c = nuvensEm(v.inicio.t);
    $('descricao').textContent = `${maiuscula(dia(v.inicio.t))}, das ${horaSeg(v.inicio.t)} às ${horaSeg(v.fim.t)}, em ${cidade.nome}. `
      + `Surge a ${direcao(v.inicio.az)}, chega a ${Math.round(v.pico.alt)}° a ${direcao(v.pico.az)} e ${v.someNaSombra ? 'se apaga ao entrar na sombra da Terra' : 'desce até sumir'} a ${direcao(v.fim.az)}.`
      + (c == null ? '' : ` Previsão: ${textoNuvens(c).split(',')[0].toLowerCase()}.`);
  } else {
    $('descricao').textContent = `${maiuscula(dia(sel.culmina))}, por volta das ${hora(sel.culmina)}, em ${cidade.nome}. Ela cruza o céu, mas não dá para ver: ${sel.motivo === 'dia' ? 'ainda está claro' : 'a Estação está na sombra da Terra'}.`;
  }
  $('repetir').hidden = !v;
  $('noglobo').hidden = !globo;
  $('calendario').hidden = !v || embutida;
  ceu.mostrar(sel, hora);
}

const nomeInteiro = (c) => [c.nome, regiao(c)].filter(Boolean).join(', ');

async function escolherCidade(c, { voar = true, guardar = true } = {}) {
  cidade = c;
  sel = null;
  nuvens = null;
  $('cidade').value = nomeInteiro(c);
  fecharLista();
  if (guardar) { try { localStorage.setItem('orbita-cidade', JSON.stringify(c)); } catch { /* sem armazenamento */ } $('aviso').textContent = ''; }
  globo?.definirCidade(c);
  if (voar) { relogio.aoVivo(); globo?.voarParaCidade(); }
  calcular();
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(2)}&longitude=${c.lon.toFixed(2)}&hourly=cloud_cover&forecast_days=11&timeformat=unixtime&timezone=UTC`);
    if (!r.ok) return;
    const j = await r.json();
    if (cidade !== c) return;
    nuvens = j.hourly;
    tabela();
    if (sel) { const antes = $('descricao').textContent; if (!antes.includes('Previsão:') && sel.visivel) { const n = nuvensEm(sel.visivel.inicio.t); if (n != null) $('descricao').textContent += ` Previsão: ${textoNuvens(n).split(',')[0].toLowerCase()}.`; } }
  } catch { /* sem previsão de nuvens; a tabela já diz isso */ }
}

// ---------- busca
let opcoes = [], marcada = -1, pedido = null, espera = 0;
const campo = $('cidade'), sug = $('sugestoes');
function fecharLista() { sug.hidden = true; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); marcada = -1; }
function abrirLista(l) {
  opcoes = l; marcada = -1;
  sug.replaceChildren(...l.map((c, i) => no('li', { id: `s${i}`, role: 'option', 'aria-selected': 'false', onpointerdown: (e) => { e.preventDefault(); }, onclick: () => escolherCidade(c) }, no('b', {}, c.nome), ` ${regiao(c)}`)));
  sug.hidden = !l.length;
  campo.setAttribute('aria-expanded', String(!!l.length));
}
function marcar(i) {
  marcada = (i + opcoes.length) % opcoes.length;
  [...sug.children].forEach((e, k) => e.setAttribute('aria-selected', String(k === marcada)));
  campo.setAttribute('aria-activedescendant', `s${marcada}`);
}
async function naRede(texto) {
  pedido?.abort();
  pedido = new AbortController();
  try { return await buscarNaRede(texto, pedido.signal); } catch { return []; }
}
campo.addEventListener('input', () => {
  clearTimeout(espera);
  const t = campo.value.trim();
  if (t.length < 2) { fecharLista(); return; }
  const local = buscarLocal(t);
  abrirLista(local);
  if (t.length > 2) espera = setTimeout(async () => { const mais = await naRede(t); if (campo.value.trim() === t && mais.length && marcada < 0 && document.activeElement === campo) abrirLista(juntar(local, mais)); }, 350);
});
campo.addEventListener('keydown', (e) => {
  if (sug.hidden) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); marcar(marcada + 1); }
  if (e.key === 'ArrowUp') { e.preventDefault(); marcar(marcada < 0 ? opcoes.length - 1 : marcada - 1); }
  if (e.key === 'Escape') fecharLista();
});
campo.addEventListener('focus', () => campo.select());
campo.addEventListener('blur', () => setTimeout(fecharLista, 120));
$('busca').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearTimeout(espera);
  const t = campo.value.trim();
  if (!t) { campo.focus(); return; }
  if (cidade && t === nomeInteiro(cidade)) { campo.blur(); escolherCidade(cidade); return; }
  const c = opcoes[marcada] ?? buscarLocal(t)[0] ?? (await naRede(t))[0];
  if (c) { campo.blur(); escolherCidade(c); } else $('aviso').textContent = `Não achei “${t}”. Tente a cidade mais próxima.`;
});
$('local').addEventListener('click', () => {
  $('aviso').textContent = 'Procurando você…';
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const p = { lat: coords.latitude, lon: coords.longitude }, m = maisProxima(p);
    escolherCidade({ ...p, nome: m && m.km < 40 ? m.cidade.nome : 'sua posição', regiao: m ? regiao(m.cidade) : '', fuso: Intl.DateTimeFormat().resolvedOptions().timeZone });
  }, () => { $('aviso').textContent = 'O navegador não liberou a localização. Digite a cidade.'; }, { timeout: 10_000, maximumAge: 600_000 });
});
if (embutida || !navigator.geolocation) $('local').hidden = true;

// ---------- controles do globo
function botoesVel() {
  for (const b of $('velocidades').children) b.setAttribute('aria-pressed', String(+b.dataset.vel === 1 ? relogio.vivo : !relogio.vivo && relogio.vel === +b.dataset.vel));
}
$('velocidades').addEventListener('click', (e) => { const v = +e.target.dataset?.vel; if (v) v === 1 ? relogio.aoVivo() : relogio.ajustar(v); });
$('ir').addEventListener('click', () => globo?.voarParaEstacao());
$('mais').addEventListener('click', () => globo?.zoom(0.78));
$('menos').addEventListener('click', () => globo?.zoom(1.3));
$('todas').addEventListener('change', tabela);
$('repetir').addEventListener('click', () => ceu.animar());
$('noglobo').addEventListener('click', () => {
  if (!sel || !globo) return;
  relogio.ajustar(20, (sel.visivel?.inicio.t ?? sel.nasce) - 60_000);
  globo.voarParaCidade(2.35);
  const alvo = innerWidth > 900 ? $('inicio') : $('globo');
  alvo.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
$('calendario').addEventListener('click', () => {
  const v = sel?.visivel;
  if (!v) return;
  const z = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
  const txt = (s) => s.replace(/([,;\\])/g, '\\$1');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbita//PT', 'BEGIN:VEVENT', `UID:${Math.round(v.inicio.t / 1000)}@orbita`, `DTSTAMP:${z(Date.now())}`,
    `DTSTART:${z(v.inicio.t)}`, `DTEND:${z(v.fim.t)}`, `SUMMARY:${txt(`Estação Espacial no céu de ${cidade.nome}`)}`,
    `DESCRIPTION:${txt(`Olhe para o ${direcao(v.inicio.az)}. Altura máxima de ${Math.round(v.pico.alt)}°.`)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora de sair', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = no('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'estacao-espacial.ics' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

const NOME_TIPO = { estacao: 'Estações', ciencia: 'Ciência', terra: 'Clima e Terra', geo: 'Geoestacionários', internet: 'Internet' };
const contagem = Object.fromEntries(TIPOS.map((t) => [t, 0]));
for (const t of TIPOS) {
  const b = no('button', { type: 'button', 'aria-pressed': 'true', style: `--cor:${CORES[t]}`, onclick: () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); globo?.ligar(t, on); } }, NOME_TIPO[t], ' ', no('span', { id: `n-${t}` }, '0'));
  $('camadas').append(b);
}

// ---------- satélite escolhido e números ao vivo
let escolhido = null;
function tique() {
  if (!issRec || !cidade) return;
  const t = relogio.agora();
  $('relogio').textContent = `${relogio.vivo ? 'Agora' : 'Simulando'}: ${fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(t).replace('.', '')}, hora de ${cidade.nome}`;
  const e = globo?.estadoEci(escolhido?.rec ?? issRec, t);
  if (e) {
    const { x, y, z } = e.position, r = Math.hypot(x, y, z), v = Math.hypot(e.velocity.x, e.velocity.y, e.velocity.z) * 3600;
    const alt = num.format(r - 6371), vel = num.format(v);
    if (escolhido) $('agora').textContent = `${escolhido.nome}: a ${alt} km de altura, a ${vel} km/h.`;
    else {
      const o = olhar(issRec, t, { lat: 0, lon: 0 });
      const g = Math.atan2(y, x) - o.g, p = { lat: (Math.asin(z / r) * 180) / Math.PI, lon: ((((g * 180) / Math.PI) % 360) + 540) % 360 - 180 };
      const m = maisProxima(p, 100);
      $('agora').textContent = `A Estação está a ${alt} km de altura, a ${vel} km/h${m ? `, ${m.km < 150 ? `sobre ${m.cidade.nome}` : `a ${num.format(m.km)} km de ${m.cidade.nome}`} (${regiao(m.cidade)})` : ''}.`;
    }
  }
  const s = relogio.vivo && !escolhido ? e : globo?.estadoEci(issRec, Date.now());
  if (s) {
    $('f-altura').textContent = `${num.format(Math.hypot(s.position.x, s.position.y, s.position.z) - 6371)} km`;
    $('f-vel').textContent = `${num.format(Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) * 3600)} km/h`;
  }
  const prox = passagens.find((p) => p.visivel && p.visivel.fim.t > Date.now());
  const f = $('falta');
  if (f && prox) {
    const d = prox.visivel.inicio.t - Date.now();
    if (d > 0) f.textContent = `Faltam ${falta(d)}.`;
  }
  if (passagens.length && passagens[0].poe < Date.now() - 5000) calcular(); // a passagem acabou: anda a fila
}
setInterval(tique, 1000);

// ---------- órbitas
function usarIss(tle, fonte) {
  const novo = maisNovo(iss, tle);
  if (novo === iss) return;
  iss = novo;
  issRec = criarSatrec(novo);
  globo?.definirIss(novo);
  const ep = epocaTle(novo.l1), dias = (Date.now() - ep) / DIA;
  $('origem').textContent = `Órbita medida em ${new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ep).replace('.', '')} (${fonte})${dias > 7 ? ': desatualizada, os horários podem errar' : ''}`;
  $('origem').classList.toggle('velha', dias > 7);
  $('f-voltas').textContent = Number(novo.l2.slice(52, 63)).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  calcular();
}

const vistos = new Set();
function semRepetir(itens) {
  // naves acopladas têm a mesma órbita da estação: um ponto só basta
  return itens.filter((s) => {
    const orb = `${s.l2.slice(8, 24)}${s.l2.slice(43, 50)}`;
    if (vistos.has(s.id) || vistos.has(orb)) return false;
    vistos.add(s.id); vistos.add(orb);
    return true;
  });
}

async function iniciar() {
  const [local] = await Promise.all([carregarLocal('stations').catch(() => null), carregarCidades()]);
  try { globo = new Globo($('globo'), { relogio, aoEscolher: (s) => { escolhido = s; tique(); } }); } catch (e) {
    console.error(e);
    $('globo').classList.add('sem3d', 'pronto');
    $('globo').textContent = 'Este navegador não conseguiu abrir o globo 3D. As passagens abaixo funcionam normalmente.';
  }
  let salva = null;
  try { salva = JSON.parse(localStorage.getItem('orbita-cidade')); } catch { /* sem armazenamento */ }
  const valida = salva && Number.isFinite(salva.lat) && Number.isFinite(salva.lon) && salva.nome && salva.fuso;
  const c = valida ? salva : peloFuso();
  if (!valida) $('aviso').textContent = `Mostrando ${c.nome}, pelo fuso do seu aparelho.`;
  botoesVel();
  escolherCidade(c, { voar: false, guardar: false });
  if (local) usarIss(local.itens.find(ehIss), local.fonte);
  if (globo) { globo.cam.position.set(...posicaoInicial()); globo.seguir = true; }

  const vivo = await carregarGrupo('stations', { aoVivo: true });
  if (vivo) usarIss(vivo.itens.find(ehIss), vivo.fonte);
  if (!issRec) { $('resposta').replaceChildren(no('p', { class: 'quando' }, 'Não consegui baixar a órbita'), no('p', {}, 'Verifique a internet e recarregue a página.')); return; }
  tique();
  if (!globo) return;
  for (const g of GRUPOS) {
    const r = g.id === 'stations' ? vivo ?? local : await carregarGrupo(g.id).catch(() => null);
    if (!r) continue;
    const itens = semRepetir(r.itens).filter((s) => !ehIss(s)).map((s) => ({ ...s, nome: s.nome.replace('CSS (TIANHE)', 'Tiangong, a estação chinesa') }));
    contagem[g.tipo] += itens.length + (g.id === 'stations' ? 1 : 0);
    $(`n-${g.tipo}`).textContent = num.format(contagem[g.tipo]);
    globo.adicionar(itens, g.tipo);
  }
}

/** Abre com a Estação em primeiro plano, na posição real dela agora. */
function posicaoInicial() {
  const e = globo.estadoEci(issRec, Date.now()), o = olhar(issRec, Date.now(), { lat: 0, lon: 0 });
  const c = Math.cos(o.g), s = Math.sin(o.g), { x, y, z } = e.position;
  const p = [x * c + y * s, z, x * s - y * c], n = Math.hypot(...p);
  const w = [p[0] / n + 0.25, p[1] / n - 0.35, p[2] / n + 0.2], k = Math.hypot(...w);
  return w.map((q) => (q / k) * 3.3);
}

iniciar();
new IntersectionObserver((es, ob) => {
  if (!es[0].isIntersecting) return;
  ob.disconnect();
  import('./estacao.js').then((m) => m.montarEstacao($('modelo'))).catch((e) => { console.error(e); $('modelo').hidden = true; });
}, { rootMargin: '600px' }).observe($('modelo'));
