import './style.css';
import { preverPassagens, criarSatrec, epocaTle, direcao, olhar } from './passagens.js';
import { GRUPOS, carregarGrupo, carregarLocal, ehIss, maisNovo } from './dados.js';
import { carregarCidades, buscarLocal, buscarNaRede, juntar, regiao, maisProxima, peloFuso } from './cidades.js';
import { TIPOS, CORES } from './globo.js';
import { Palco } from './palco.js';
import { Ceu } from './ceu.js';
import { Roteiro, odometro, parado } from './roteiro.js';
import { Som } from './som.js';
import { ligarMotor, motor } from './motor.js';
import { FICHAS } from './fichas.js';
import { DETALHES } from './detalhes.js';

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

let cidade = null, iss = null, issRec = null, passagens = [], sel = null, nuvens = null, globo = null, palco = null;
document.documentElement.classList.add('antes');
const roteiro = new Roteiro();
const ceu = new Ceu($('trajeto'), $('astros'));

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
  const n = passagens.length, v = visiveis.length;
  $('t-voltas').textContent = `Nos próximos 10 dias ela cruza o céu de ${cidade.nome} ${n} ${plural(n, 'vez', 'vezes')}. ${v ? `Em ${v === 1 ? 'uma' : v} delas dá para ver.` : 'Desta vez, sempre de dia ou na sombra.'}`;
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
    passando ? no('p', { class: 'falta' }, 'Corra para fora.') : no('div', { class: 'conta', id: 'conta', role: 'timer', 'aria-label': `Faltam ${falta(v.inicio.t - agora)}` }),
  );
}

/** Contagem até a próxima passagem, no começo e no fim da página. */
function contar() {
  const p = passagens.find((q) => q.visivel && q.visivel.fim.t > Date.now());
  const d = p ? Math.max(0, p.visivel.inicio.t - Date.now()) : 0, s = Math.floor(d / 1000);
  const partes = [[Math.floor(s / 86400), 'dias'], [Math.floor(s / 3600) % 24, 'horas'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 's']].filter(([n], i) => i || n);
  const c = $('conta');
  if (c && p) {
    if (c.children.length !== partes.length) c.replaceChildren(...partes.map(([, u]) => no('div', {}, no('span', {}), no('small', {}, u))));
    partes.forEach(([n], i) => odometro(c.children[i].firstElementChild, String(n).padStart(2, '0')));
  }
  const f = $('fim-conta');
  f.hidden = !p || !d;
  if (p && d) odometro(f, partes.map(([n]) => String(n).padStart(2, '0')).join(':'));
  $('calendario2').hidden = !p || embutida;
  $('fim-texto').textContent = !p ? 'Volte em alguns dias: as noites boas vêm em ciclos.' : d ? `Falta isto para ela cruzar o céu de ${cidade.nome}. Avise alguém.` : `Ela está passando agora no céu de ${cidade.nome}. Vá olhar.`;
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
  const corpo = lista.map((p, i) => {
    const v = p.visivel, t = v?.inicio.t ?? p.culmina, alt = v?.pico.alt ?? p.alturaMaxima;
    const botao = no('button', { type: 'button', class: 'linha', 'aria-pressed': String(p === sel), onclick: () => { sel = p; tabela(); mostrarSel(); document.querySelector('.lista .linha[aria-pressed=true]')?.focus({ preventScroll: true }); irPara($('passagens')); ceu.colocar(1); } },
      no('b', {}, hora(t)), ` ${dia(t)}`);
    const cel = (rot, ...f) => no('td', { 'data-l': rot }, ...f);
    const barra = no('span', { class: 'altura', 'aria-hidden': 'true' }, no('i', { style: `width:${Math.round((alt / 90) * 100)}%;--i:${i}` }));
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

const irPara = (el) => el.scrollIntoView({ behavior: parado ? 'auto' : 'smooth' });

/** Os três passos da noite, com os dados da passagem escolhida. */
function passosDaNoite() {
  const v = sel?.visivel, s = $('passagens');
  s.classList.toggle('sem-visivel', !v);
  if (!v) return;
  $('p1-t').textContent = `Às ${hora(v.inicio.t - 600_000)}, vá para fora`;
  $('p2-t').textContent = `Olhe para o ${direcao(v.inicio.az)}`;
  $('p2-d').textContent = `Às ${hora(v.inicio.t)} ela ${v.surgeDaSombra ? 'sai da sombra' : 'aparece'} a ${Math.round(v.inicio.alt)}° do horizonte. Um punho com o braço esticado mede uns 10°.`;
  $('p3-t').textContent = `Siga com os olhos por ${duracao(v.fim.t - v.inicio.t)}`;
}

function mostrarSel() {
  passosDaNoite();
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
$('repetir').addEventListener('click', () => { $('passagens').classList.add('contando'); ceu.animar(() => $('passagens').classList.remove('contando')); });
$('noglobo').addEventListener('click', () => {
  if (!sel || !globo) return;
  relogio.ajustar(20, (sel.visivel?.inicio.t ?? sel.nasce) - 60_000);
  globo.voarParaCidade(2.35);
  irPara($('aovivo'));
});
const salvar = (p) => {
  const v = p?.visivel;
  if (!v) return;
  const z = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
  const txt = (s) => s.replace(/([,;\\])/g, '\\$1');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbita//PT', 'BEGIN:VEVENT', `UID:${Math.round(v.inicio.t / 1000)}@orbita`, `DTSTAMP:${z(Date.now())}`,
    `DTSTART:${z(v.inicio.t)}`, `DTEND:${z(v.fim.t)}`, `SUMMARY:${txt(`Estação Espacial no céu de ${cidade.nome}`)}`,
    `DESCRIPTION:${txt(`Olhe para o ${direcao(v.inicio.az)}. Altura máxima de ${Math.round(v.pico.alt)}°.`)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora de sair', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = no('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'estacao-espacial.ics' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('calendario').addEventListener('click', () => salvar(sel));
$('calendario2').addEventListener('click', () => salvar(passagens.find((p) => p.visivel && p.visivel.fim.t > Date.now())));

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
    $('vel-bordo').textContent = `${num.format(Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) * 3600)} km/h`;
    if (relogio.vivo && !escolhido) $('onde-iss').textContent = $('agora').textContent;
  }
  contar();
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
  palco?.trilha.tracar(globo.trilhaDoDia(Date.now()));
  const ep = epocaTle(novo.l1), dias = (Date.now() - ep) / DIA;
  $('origem').textContent = `Órbita medida em ${new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ep).replace('.', '')} (${fonte})${dias > 7 ? ': desatualizada, os horários podem errar' : ''}`;
  $('origem').classList.toggle('velha', dias > 7);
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

// ---------- entrada: o Sol sobe conforme os arquivos chegam
let prontos = 0, mostrado = 0, aberto = false;
const PECAS = 6; // três mapas, dois modelos e o ensaio das cenas
const chegou = () => { prontos++; };
function abrir() {
  if (aberto) return;
  aberto = true;
  document.documentElement.classList.remove('antes');
  $('entrada').classList.add('abriu');
  setTimeout(() => $('entrada').remove(), 1400);
}
setTimeout(abrir, 9000); // rede lenta não prende ninguém do lado de fora

// ---------- régua de capítulos
const CAPITULOS = [['inicio', 'Início', ['inicio']], ['satelites', 'Satélites', ['enxame']], ['abordo', 'A bordo', ['janela']], ['trajeto-dia', '24 horas', ['trilha']], ['estacao', 'A Estação', ['raiox']], ['porque', 'A luz', ['sombra']], ['passagens', 'Seu céu', ['mergulho', 'ceu']], ['dez-dias', '10 dias', ['noites']], ['aovivo', 'Ao vivo', ['aovivo', 'fim']]];
const marcos = CAPITULOS.map(([alvo, nome, cenas]) => {
  const a = no('a', { href: `#${alvo}`, 'aria-label': nome }, no('span', { 'aria-hidden': 'true' }, nome));
  $('regua').append(a);
  return { a, cenas: cenas.map((c) => roteiro.cena(c)), p: -1 };
});
let capitulo = -1;
const som = new Som();
$('som').addEventListener('click', async () => { const on = await som.alternar(); $('som').setAttribute('aria-pressed', String(on)); $('som').querySelector('span').textContent = on ? 'Som ligado' : 'Som desligado'; });

function regua() {
  const meio = roteiro.y + roteiro.vh * 0.5;
  marcos.forEach((m, i) => {
    if (m.sumiu !== (m.cenas[0].alt === 0)) { m.sumiu = m.cenas[0].alt === 0; m.a.hidden = m.sumiu; }
    if (m.sumiu) return;
    const ini = m.cenas[0].topo, fim = m.cenas.at(-1).topo + m.cenas.at(-1).alt, p = Math.min(1, Math.max(0, (meio - ini) / (fim - ini)));
    if (Math.abs(p - m.p) > 0.002 || (p !== m.p && (p === 0 || p === 1))) { m.p = p; m.a.style.setProperty('--p', p.toFixed(3)); }
    if (meio >= ini && meio < fim && capitulo !== i) {
      marcos[capitulo]?.a.removeAttribute('aria-current');
      m.a.setAttribute('aria-current', 'true');
      if (capitulo >= 0) som.nota(i);
      capitulo = i;
      document.documentElement.classList.toggle('no-inicio', i === 0);
      for (const l of document.querySelectorAll('.topo nav a')) l.getAttribute('href') === m.a.getAttribute('href') ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current');
    }
  });
}

// a barra de cima sai da frente quando a pessoa desce e volta quando ela sobe
let yAntes = scrollY;
addEventListener('scroll', () => { const d = scrollY - yAntes; if (Math.abs(d) > 8) { $('topo').classList.toggle('recolhe', d > 0 && scrollY > innerHeight * 0.6); yAntes = scrollY; } }, { passive: true });
$('topo').addEventListener('focusin', () => $('topo').classList.remove('recolhe'));

// girar a Estação com o dedo ou o mouse
{
  const t = roteiro.cena('raiox').el.querySelector('.tela'); let x = null;
  t.addEventListener('pointerdown', (e) => { x = e.clientX; });
  t.addEventListener('click', (e) => {
    if (!palco || andou > 6) return; const p = roteiro.cena('raiox').p;
    if (p < 0.2) { const q = palco.noCampo(e.clientX, e.clientY); if (q && palco.nave.campo.chutar(q.x, q.z)) som.nota(3); } // toque no campo: chuta a bola
    else if (p > 0.4 && p < 0.87) { const g = palco.naPeca(e.clientX, e.clientY); palco.inspeciona = g === palco.inspeciona ? null : g; palco.yInsp = scrollY; } // toque numa peça: chega perto dela
  });
  addEventListener('pointermove', (e) => { if (x === null || !palco) return; const d = e.clientX - x; x = e.clientX; palco.giro += d * 0.006; palco.giroV = d * 0.25; }, { passive: true });
  for (const f of ['pointerup', 'pointercancel']) addEventListener(f, () => { x = null; });
}
// arrastar, tocar e apontar: cada capítulo responde de um jeito
let andou = 0;
{
  let onde = null, ax = 0, ay = 0, visto = 0;
  const cenaDe = (alvo) => alvo.closest?.('[data-cena]')?.dataset.cena ?? (alvo.tagName === 'CANVAS' ? roteiro.cenas[roteiro.atual ?? 0].id : undefined), livre = (alvo) => !alvo.closest?.('a, button, input, label, .painel, .mesa');
  addEventListener('pointerdown', (e) => {
    andou = 0; ax = e.clientX; ay = e.clientY; onde = livre(e.target) ? cenaDe(e.target) : null; if (!palco || !onde) return;
    if (['enxame', 'trilha', 'janela', 'sombra'].includes(onde)) palco.segura = true;
    if (onde === 'sombra') { palco.sombra.pega = true; if (e.pointerType !== 'touch') palco.fSombra = palco.naOrbita(e.clientX, e.clientY); palco.pSombra = roteiro.cena('sombra').p; }
  }, { passive: true });
  addEventListener('pointermove', (e) => {
    if (!palco) return;
    if (onde && e.buttons) {
      const dx = e.clientX - ax, dy = e.clientY - ay; ax = e.clientX; ay = e.clientY; andou += Math.abs(dx) + Math.abs(dy);
      if (onde === 'enxame' || onde === 'trilha') { palco.volta -= dx * 0.005; palco.voltaV = -dx * 0.12; }
      if (onde === 'janela') { const o = palco.olho; o.ax = Math.max(-1, Math.min(1, o.ax - (dx / innerWidth) * 3)); o.ay = Math.max(-1, Math.min(1, o.ay + (dy / innerHeight) * 3)); }
      if (onde === 'sombra') palco.fSombra = palco.naOrbita(e.clientX, e.clientY);
      if (onde === 'ceu' && ceu.p?.visivel) { const r = $('trajeto').getBoundingClientRect(); ceu.mao = ceu.fracao(e.clientX - r.left); ceu.yMao = scrollY; ceu.tocando = null; $('passagens').classList.remove('contando'); }
    } else if (e.pointerType !== 'touch' && globo.curioso && performance.now() - visto > 50) { visto = performance.now(); globo.mostrarDica(cenaDe(e.target) === 'enxame' ? globo.achar(e.clientX, e.clientY, 16) : null); }
  }, { passive: true });
  for (const f of ['pointerup', 'pointercancel']) addEventListener(f, () => { onde = null; if (palco) { palco.segura = false; palco.sombra.pega = false; } });
  addEventListener('click', (e) => {
    if (!palco || parado || andou > 8 || !livre(e.target)) return;
    const c = cenaDe(e.target); if (!c) return;
    if (c === 'ceu') { const r = $('astros').getBoundingClientRect(); ceu.riscar(e.clientX - r.left, e.clientY - r.top); return; }
    palco.tocar(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
    if (c === 'enxame' && globo.curioso) globo.mostrarDica(globo.achar(e.clientX, e.clientY, 28));
    if (c === 'fim' && palco.letreiro.ativo) { palco.letreiro.proxima(); som.nota(5); }
  });
}
// botões que puxam de leve na direção do cursor
if (matchMedia('(pointer: fine)').matches && !parado) for (const b of document.querySelectorAll('.botao')) {
  b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * 0.16}px ${(e.clientY - r.top - r.height / 2) * 0.28}px`; });
  b.addEventListener('pointerleave', () => { b.style.translate = ''; b.style.transition = 'translate .6s cubic-bezier(.16,1,.3,1), scale .3s'; setTimeout(() => { b.style.transition = ''; }, 600); });
}

// ---------- o laço: um só para a página inteira, no ritmo da tela da pessoa (60, 120, 144 Hz…)
const guardado = new Map(); // só escreve no DOM o que mudou
function css(el, nome, v) { const k = `${el.id}${nome}`; if (guardado.get(k) !== v) { guardado.set(k, v); el.style.setProperty(nome, v); } }
function texto(id, v) { const e = $(id); if (e.textContent !== v) e.textContent = v; }
const faixa = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cotas = { linhas: [...$('cotas').children], nomes: [...$('medidas').children], on: false };
const letra = document.querySelector('.palco-letreiro');
const vivoTexto = document.querySelector('.vivo-texto'); vivoTexto.id = 'vivo-texto';
const notas = [...$('etiquetas').children].map((e) => ({ e, o: {}, x: 0, y: 0, k: 0 })); let fichaDe = -1; const troca = { vez: -1, firme: 0, desde: 9 }; const IDS = Object.keys(FICHAS); // na ordem de chegada, a mesma do modelo
let ultimo = 0, totalVisto = 0;

function quadro(agora) {
  requestAnimationFrame(quadro);
  const ms = agora - ultimo, dt = Math.min(0.05, ms / 1000); ultimo = agora;
  if (!aberto) {
    mostrado += (Math.min(1, prontos / PECAS) - mostrado) * (1 - Math.exp(-dt * 7));
    const v = mostrado > 0.985 ? 1 : mostrado;
    $('entrada').style.setProperty('--c', v.toFixed(3)); texto('carga', String(Math.round(v * 100)));
    if (v === 1 || !palco) abrir();
  }
  const onde = roteiro.avancar(dt), t = agora / 1000;
  regua(); som.seguir(roteiro.vel);
  const C = (id) => roteiro.cena(id);

  // céu da pessoa
  const c = C('ceu');
  if (c.perto) {
    const p = parado ? 0 : c.p, tela = $('quintal');
    css(tela, '--surge', (palco && !parado ? faixa(0.84, 0.99, c.entra) : 1).toFixed(3)); // surge por cima das nuvens, pouco antes de prender
    const noite = faixa(0.26, 0.42, p); css(tela, '--noite', noite.toFixed(3)); css(tela, '--noite2', noite.toFixed(3));
    const casas = tela.querySelector('.casas'); casas.style.transform = `translate3d(${(-(palco?.mx ?? 0) * 9).toFixed(1)}px,0,0) scale(${(1.03 + (1 - faixa(0, 0.2, p)) * 0.12).toFixed(4)})`;
    if (!ceu.tocar(agora) && sel?.visivel) {
      if (ceu.mao != null && Math.abs(scrollY - ceu.yMao) > 40) ceu.mao = null;
      const f = ceu.mao ?? (parado || p < 0.27 ? 1 : p < 0.58 ? 0 : Math.min(1, (p - 0.58) / 0.36));
      if (Math.abs(f - ceu.f) > 0.0005 || (f !== ceu.f && (f === 0 || f === 1))) ceu.colocar(f);
      const contando = !parado && ceu.mao == null && p > 0.27 && p < 0.955;
      if (c.contando !== contando) { c.contando = contando; c.el.classList.toggle('contando', contando); }
      const alvo = p > 0.43 && p < 0.6;
      if (c.alvo !== alvo) { c.alvo = alvo; const nome = direcao(sel.visivel.inicio.az); for (const e of $('trajeto').querySelectorAll('.cardeal')) e.classList.toggle('alvo', alvo && (e.textContent === nome || e.textContent === SIGLA[nome])); }
      if (p > 0.57 && ceu.q) {
        const o = olhar(issRec, ceu.q.t, cidade);
        texto('l-hora', horaSeg(ceu.q.t)); texto('l-alt', `${Math.round(o.alt)}°`); texto('l-dist', `${num.format(o.dist)} km`);
      }
    }
    ceu.quadro(t, noite, p > 0.27 && p < 0.46 && !ceu.tocando ? 0 : 1);
  }
  const n = C('noites');
  if (n.perto) { css($('mesa'), '--m', parado ? '1' : faixa(0.05, 0.8, Math.min(1, n.entra + (n.p > 0 ? 1 : 0))).toFixed(3)); if (n.entra > 0.45) $('mesa').classList.add('vista'); }
  const f = C('fim'); if (f.perto) css(document.querySelector('.fim .tela'), '--p', parado ? '1' : faixa(0, 0.9, f.p).toFixed(4));
  const h = C('inicio');
  if (h.perto && !parado && innerWidth > 900) { const k = faixa(0, 0.9, h.p), e = h.el.querySelector('.tela'); if (h.k !== k) { h.k = k; e.style.opacity = 1 - k; e.style.transform = k ? `translate3d(0,${(-k * 120).toFixed(1)}px,0)` : ''; e.style.visibility = k > 0.99 ? 'hidden' : ''; } }
  const q = C('enxame'); if (q.perto && q.entra > 0.55 && contagemTotal()) { const s = num.format(contagemTotal()); if (s !== totalVisto) { totalVisto = s; odometro($('total'), s); } }
  if (q.perto) { if (q.p > 0.2) odometro($('q-internet'), num.format(contagem.internet)); if (q.p > 0.48) odometro($('q-geo'), num.format(contagem.geo)); }

  const av = C('aovivo'); if (av.perto) css(vivoTexto, '--k', parado ? '1' : faixa(0.45, 1, av.entra).toFixed(3));

  if (!palco) return;
  if (aberto) palco.abertura = Math.min(1, palco.abertura + dt / (parado ? 0.01 : 3.4));
  const coberto = (onde.de === 'ceu' && c.p > 0.04 && c.sai <= 0) || document.hidden;
  if (coberto) { globo.vivo = false; return; }
  if (palco.aquecendo) return;
  if (aberto) palco.vigiar(ms);
  palco.vel = roteiro.vel;
  globo.curioso = onde.de === 'enxame' && onde.k < 0.3 && C('enxame').p > 0.05 && C('enxame').p < 0.8;
  if (f.perto && palco.letreiro.ativo && !parado) { const r = letra.getBoundingClientRect(), A = innerHeight; palco.letra = { perto: true, p: Math.max(0, f.entra * 1.5 - 0.7), caixa: { x: 0, y: 1 - ((r.top + r.height * 0.54) / A) * 2, l: Math.min(palco.asp * 1.72, 3.5) }, cidade: cidade?.nome }; } else palco.letra = { perto: false, caixa: { x: 0, y: 0, l: 1 }, p: 0 };
  const sb = C('sombra'); if (palco.fSombra !== null && !palco.segura && Math.abs(sb.p - palco.pSombra) > 0.012) { palco.fSombra += (sb.p - palco.fSombra) * (1 - Math.exp(-dt * 5)); if (Math.abs(sb.p - palco.fSombra) < 0.004) palco.fSombra = null; }
  palco.quadro(dt, onde);
  const tr = C('trilha'); if (tr.perto) odometro($('n-voltas'), Math.max(0, faixa(0.02, 0.78, tr.p) * 15.5).toFixed(1).replace('.', ',').padStart(4, '\u2007'));
  document.documentElement.dataset.nivel = palco.nivel;

  // medidas da Estação e do campo, presas ao 3D
  const x = C('raiox'), md = x.perto && palco.nave ? faixa(0.075, 0.135, x.p) * (1 - faixa(0.18, 0.2, x.p)) : 0;
  if (md > 0 || cotas.on) {
    cotas.on = md > 0;
    const alt = palco.altura ?? 20;
    // [metros, meio-comprimento, eixo, afastamento, altura, quer a borda de cima da tela?]
    [[109, 54.6, 'z', 45, 8, true], [73, 36.5, 'x', 66, 8, false], [105, 52.5, 'z', 42, -alt, false], [68, 34, 'x', 60, -alt, true]].forEach(([m, h, eixo, af, y, cima], i) => {
      const pt = (a, b, o) => (eixo === 'z' ? palco.naTela(b, y, a, o) : palco.naTela(a, y, b, o));
      const p1 = { ...pt(0, af, {}) }, p2 = { ...pt(0, -af, {}) }, lado = i === 1 || i === 3 ? (i === 1 ? (p1.x > p2.x ? 1 : -1) : (p1.x > p2.x ? -1 : 1)) : (p1.y < p2.y) === cima ? 1 : -1;
      const k = faixa(i * 0.12, i * 0.12 + 0.6, md), a = pt(-h * k, af * lado, {}), b = pt(h * k, af * lado, {});
      const dx = b.x - a.x, dy = b.y - a.y, n = Math.hypot(dx, dy) || 1, ux = (-dy / n) * 7, uy = (dx / n) * 7, L = cotas.linhas[i].children;
      const por = (e, x1, y1, x2, y2) => { e.setAttribute('x1', x1.toFixed(1)); e.setAttribute('y1', y1.toFixed(1)); e.setAttribute('x2', x2.toFixed(1)); e.setAttribute('y2', y2.toFixed(1)); };
      por(L[0], a.x, a.y, b.x, b.y); por(L[1], a.x - ux, a.y - uy, a.x + ux, a.y + uy); por(L[2], b.x - ux, b.y - uy, b.x + ux, b.y + uy);
      cotas.linhas[i].style.opacity = Math.min(1, k * 3) * Math.min(1, md * 3);
      const e = cotas.nomes[i], t = `${Math.round(m * k)} m`; if (e.textContent !== t) e.textContent = t;
      e.style.opacity = Math.min(1, k * 2) * Math.min(1, md * 3);
      e.style.transform = `translate3d(${Math.min(innerWidth - 90, Math.max(8, (a.x + b.x) / 2)).toFixed(1)}px,${((a.y + b.y) / 2).toFixed(1)}px,0) translate(-50%,-50%)`;
    });
  }

  // ficha e nome da peça que está chegando (ou da que a pessoa tocou)
  const nv = palco?.nave;
  if (x.perto && !parado) {
    if (palco?.inspeciona != null && (Math.abs(scrollY - palco.yInsp) > 110 || x.p > 0.88)) palco.inspeciona = null;
    const T = Math.max(0, Math.min(1, (x.p - 0.4) / 0.47)) * 36.2, vez = palco?.inspeciona ?? Math.min(IDS.length - 1, Math.floor(T));
    // rolando depressa o texto não pisca: troca quando a vez se firma ou, no máximo, três vezes por segundo
    if (vez !== troca.vez) { troca.vez = vez; troca.firme = 0; } troca.firme += dt; troca.desde += dt;
    const muda = vez !== fichaDe && (fichaDe < 0 || troca.firme > 0.09 || troca.desde > 0.33), i = muda ? vez : fichaDe, F = FICHAS[IDS[i]], D = DETALHES[IDS[i]] ?? [];
    if (muda) {
      fichaDe = i; const calma = troca.desde > 0.6; troca.desde = 0; /* no meio de uma rolagem rápida só troca o texto, sem apagar */ const e = $('ficha'); texto('f-ano', F[1]); texto('f-nome', F[0]); texto('f-texto', F[3]); texto('f-conta', `${i + 1} de ${IDS.length}`); for (const q of notas) q.k = 0;
      D.forEach((d, j) => { notas[j].e.textContent = d[4]; }); notas.forEach((q) => { q.larg = q.e.offsetWidth; q.alt = q.e.offsetHeight; q.novo = true; });
      e.classList.toggle('longo', F[1].length > 4); e.classList.remove('troca'); if (calma) { e.offsetWidth; e.classList.add('troca'); } if (x.p > 0.4 && x.p < 0.87) som.nota(i % 8);
    }
    css($('ficha'), '--c', ((i + 1) / IDS.length).toFixed(3)); $('ficha').classList.toggle('perto', palco?.inspeciona != null);
    if (nv?.esquema) {
    // chamadas: cada detalhe da peça que está na vitrine (ou que a pessoa tocou) ganha um nome e uma linha até ele
    const visto = palco.inspeciona != null ? (i === palco.inspeciona ? palco.inspW ?? 0 : 0) : i === 0 ? (T < 1 ? 1 : 0) : nv.naVitrine(i), liga = faixa(0.39, 0.41, x.p) * (1 - faixa(0.868, 0.885, x.p)), A = innerHeight, W = innerWidth, largo = W > 900;
    const meio = (nv.onde(i, notas.c ??= {}), palco.naTela(notas.c.x, notas.c.y, notas.c.z, notas.m ??= {})), s2 = 1 - Math.exp(-dt * 10), teto = largo ? 100 : 78, chao = largo ? A - 100 : A * 0.53, esq = largo ? Math.min(W * 0.47, W * 0.0225 + 560) : 8, postas = [];
    notas.forEach((q, j) => {
      const d = D[j], p3 = d && nv.ponto(d[0], d[1], d[2], d[3], q.p ??= {}); q.k += ((d && !p3.atras ? visto * liga : 0) - q.k) * (1 - Math.exp(-dt * 12)); q.k = Math.min(q.k, i ? visto : 1); q.e.style.opacity = Math.min(1, q.k * 1.6).toFixed(3); if (!d || q.k < 0.01) return;
      palco.naTela(p3.x, p3.y, p3.z, q.o);
      const dx0 = q.o.x - meio.x, dy0 = q.o.y - meio.y, n = Math.hypot(dx0, dy0) || 1, lon = largo ? 92 : 46, dir = q.novo ? (q.dir = dx0 >= 0 ? 1 : -1) : dx0 * q.dir < -70 ? (q.dir = -q.dir) : q.dir; // só troca de lado quando o ponto passa bem do meio
      let tx = Math.min(W - q.larg - 10, Math.max(esq, q.o.x + dir * lon - (dir < 0 ? q.larg : 0))), ty = Math.min(chao - q.alt, Math.max(teto, q.o.y + (dy0 / n || -1) * lon * 0.9 - q.alt / 2));
      for (const o of postas) if (tx < o.x + o.larg + 10 && tx + q.larg + 10 > o.x && Math.abs(ty - o.ty) < q.alt + 8) ty = ty >= o.ty && o.ty + o.alt + 8 + q.alt < chao ? o.ty + o.alt + 8 : o.ty - q.alt - 8;
      if (q.o.x > tx - 12 && q.o.x < tx + q.larg + 12 && q.o.y > ty - 12 && q.o.y < ty + q.alt + 12) ty = q.o.y - 26 - q.alt > teto && dy0 < 0 ? q.o.y - 26 - q.alt : q.o.y + 26 + q.alt < chao ? q.o.y + 26 : q.o.y - 26 - q.alt; // nunca por cima do próprio ponto
      q.ty = ty; postas.push(q); if (q.novo) { q.novo = false; q.x = tx; q.y = ty; } q.x += (tx - q.x) * s2; q.y += (ty - q.y) * s2;
      // a linha sai da borda do nome que está mais perto do ponto
      const bx = Math.min(q.x + q.larg, Math.max(q.x, q.o.x)), by = Math.min(q.y + q.alt, Math.max(q.y, q.o.y)), dx = q.o.x - bx, dy = q.o.y - by, c = q.e.style;
      c.transform = `translate3d(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px,0)`; c.setProperty('--x', `${(bx - q.x).toFixed(1)}px`); c.setProperty('--y', `${(by - q.y).toFixed(1)}px`); c.setProperty('--l', `${Math.hypot(dx, dy).toFixed(1)}px`); c.setProperty('--a', `${Math.atan2(dy, dx).toFixed(3)}rad`); c.setProperty('--v', q.k.toFixed(3));
    });
    }
  } else if (notas[0].k || notas[1].k) for (const q of notas) { q.k = 0; q.e.style.opacity = 0; }
  const s = C('sombra');
  if (s.perto) {
    const v = $('visto'); css(v, '--k', (faixa(0.02, 0.12, s.p) * (1 - s.sai)).toFixed(3)); css(v, '--f', faixa(0.22, 0.98, palco.fSombra ?? s.p).toFixed(4)); css(v, '--b', (palco.brilhoVisto ?? 0).toFixed(3));
  }
}
const SIGLA = { norte: 'N', nordeste: 'NE', leste: 'L', sudeste: 'SE', sul: 'S', sudoeste: 'SO', oeste: 'O', noroeste: 'NO' };
const contagemTotal = () => Object.values(contagem).reduce((a, b) => a + b, 0);

async function iniciar() {
  await Promise.race([ligarMotor('./motor.wasm'), new Promise((r) => setTimeout(r, 3000))]);
  try { palco = new Palco($('globo'), { relogio, aoEscolher: (s) => { escolhido = s; tique(); }, aoCarregar: chegou }); globo = palco.globo; if (palco.letreiro.ativo && !parado) document.documentElement.classList.add('graos'); if (/[?&]teste/.test(location.search)) window.orbita = { palco, globo, roteiro, ceu }; palco.perto.then(() => { palco.nave.campo.aoMarcar = (n) => { $('placar').textContent = n === 1 ? 'Gol!' : `${n} gols!`; $('placar').classList.remove('pula'); $('placar').offsetWidth; $('placar').classList.add('pula'); som.nota(7); }; }); palco.aquecer().catch(console.error).then(() => { palco.aquecendo = false; chegou(); }); } catch (e) {
    console.error(e);
    document.documentElement.classList.add('sem3d');
    roteiro.medir();
  }
  document.querySelector('.casas').decode?.().catch(() => {});
  requestAnimationFrame((t) => { ultimo = t; quadro(t); });
  const [local] = await Promise.all([carregarLocal('stations').catch(() => null), carregarCidades()]);
  let salva = null;
  try { salva = JSON.parse(localStorage.getItem('orbita-cidade')); } catch { /* sem armazenamento */ }
  const valida = salva && Number.isFinite(salva.lat) && Number.isFinite(salva.lon) && salva.nome && salva.fuso;
  const c = valida ? salva : peloFuso();
  if (!valida) $('aviso').textContent = `Mostrando ${c.nome}, pelo fuso do seu aparelho.`;
  botoesVel();
  escolherCidade(c, { voar: false, guardar: false });
  if (local) usarIss(local.itens.find(ehIss), local.fonte);
  if (globo && issRec) { globo.livre.position.set(...posicaoInicial()); globo.seguir = true; }
  tique();

  const vivo = await carregarGrupo('stations', { aoVivo: true });
  if (vivo) usarIss(vivo.itens.find(ehIss), vivo.fonte);
  if (!issRec) { $('resposta').replaceChildren(no('p', { class: 'quando' }, 'Não consegui baixar a órbita'), no('p', {}, 'Verifique a internet e recarregue a página.')); return; }
  tique();
  for (const g of GRUPOS) {
    const r = g.id === 'stations' ? vivo ?? local : await carregarGrupo(g.id).catch(() => null);
    if (!r) continue;
    const itens = semRepetir(r.itens).filter((s) => !ehIss(s)).map((s) => ({ ...s, nome: s.nome.replace('CSS (TIANHE)', 'Tiangong, a estação chinesa') }));
    contagem[g.tipo] += itens.length + (g.id === 'stations' ? 1 : 0);
    $(`n-${g.tipo}`).textContent = num.format(contagem[g.tipo]);
    globo?.adicionar(itens, g.tipo);
  }
}

/** O capítulo ao vivo abre com a Estação em primeiro plano, na posição real dela agora. */
function posicaoInicial() {
  const e = globo.estadoEci(issRec, Date.now()), o = olhar(issRec, Date.now(), { lat: 0, lon: 0 });
  const c = Math.cos(o.g), s = Math.sin(o.g), { x, y, z } = e.position;
  const p = [x * c + y * s, z, x * s - y * c], n = Math.hypot(...p);
  const w = [p[0] / n + 0.25, p[1] / n - 0.35, p[2] / n + 0.2], k = Math.hypot(...w);
  return w.map((q) => (q / k) * 3.3);
}

iniciar();
