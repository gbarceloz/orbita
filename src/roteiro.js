// O roteiro: transforma a rolagem em progresso de cada capítulo e anima os textos.
// A rolagem é a nativa do navegador; só o que é desenhado segue com uma pequena inércia.
export const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
const limitar = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const suave = (t) => t * t * (3 - 2 * t);

/** Parte o texto em palavras que entram uma depois da outra. */
export function emPalavras(el) {
  const palavras = el.textContent.trim().split(/[ \n]+/); // o espaço rígido segura palavras juntas
  el.replaceChildren(...palavras.flatMap((p, i) => { const s = document.createElement('span'); s.className = 'pl'; s.style.setProperty('--i', i); s.textContent = p; return i ? [' ', s] : [s]; }));
  el.style.setProperty('--n', palavras.length);
}
/** Parte em letras, sem quebrar palavras no meio. */
export function emLetras(el) {
  let n = 0;
  const texto = el.textContent.trim();
  el.setAttribute('aria-label', texto);
  el.replaceChildren(...texto.split(/\s+/).flatMap((p, k) => {
    const s = document.createElement('span'); s.className = 'pv'; s.setAttribute('aria-hidden', 'true');
    for (const l of p) { const e = document.createElement('span'); e.className = 'lt'; e.style.setProperty('--i', n++); e.textContent = l; s.append(e); }
    return k ? [' ', s] : [s];
  }));
}

export class Roteiro {
  constructor() {
    document.querySelectorAll('[data-palavras]').forEach(emPalavras);
    document.querySelectorAll('[data-letras]').forEach(emLetras);
    this.cenas = [...document.querySelectorAll('[data-cena]')].map((el) => ({
      el, id: el.dataset.cena, p: 0, entra: 0, lento: el.dataset.lento?.split(',').map(Number), // de, até, quantas vezes mais rolagem esse trecho leva
      passos: [...el.querySelectorAll('.passo')].map((e) => ({ e, de: +e.dataset.de, ate: +e.dataset.ate, k: -1, s: -1 })),
    }));
    this.y = scrollY; this.vel = 0; this.onde = { de: 'inicio', para: null, k: 0, pDe: 0, pPara: 0 };
    this.medir();
    new ResizeObserver(() => this.medir()).observe(document.body);
    addEventListener('resize', () => this.medir());
  }

  medir() {
    this.vh = innerHeight;
    const y = scrollY;
    for (const c of this.cenas) { const b = c.el.getBoundingClientRect(); c.topo = b.top + y; c.alt = b.height; }
  }

  cena(id) { return this.cenas.find((c) => c.id === id); }

  avancar(dt) {
    const alvo = scrollY, antes = this.y;
    if (parado || Math.abs(alvo - this.y) > this.vh * 6) this.y = alvo;
    else this.y += (alvo - this.y) * (1 - Math.exp(-dt * 8.5));
    if (Math.abs(alvo - this.y) < 0.3) this.y = alvo;
    this.vel += ((this.y - antes) / Math.max(dt, 0.001) / this.vh - this.vel) * (1 - Math.exp(-dt * 8));
    let atual = 0;
    this.cenas.forEach((c, i) => {
      const curso = c.alt - this.vh;
      c.p = curso > 1 ? limitar((this.y - c.topo) / curso) : this.y >= c.topo ? 1 : 0;
      if (c.lento) { const [a, b, m] = c.lento, q = c.p * (1 + (b - a) * (m - 1)); c.p = q < a ? q : q < a + (b - a) * m ? a + (q - a) / m : q - (b - a) * (m - 1); }
      c.entra = limitar((this.y + this.vh - c.topo) / this.vh);
      c.sai = limitar((this.y - c.topo - c.alt + this.vh) / this.vh);
      if (c.entra > 0) atual = i;
      c.perto = c.entra > 0 && this.y < c.topo + c.alt;
      if (c.perto || c.antesPerto) for (const p of c.passos) this.passo(c, p);
      c.antesPerto = c.perto;
    });
    const c = this.cenas[atual], o = this.onde;
    if (c.entra >= 1 || !atual) Object.assign(o, { de: c.id, para: null, k: 0, pDe: c.p, pPara: 0 });
    else { const a = this.cenas[atual - 1]; Object.assign(o, { de: a.id, para: c.id, k: suave(c.entra), pDe: a.p, pPara: c.p }); }
    this.atual = atual;
    return o;
  }

  passo(c, p) {
    if (parado) return;
    // antes de prender, o progresso é negativo: textos do começo entram enquanto a cena chega
    const q = c.p > 0 ? c.p : (c.entra - 1) * 0.6, ini = p.de <= 0.03 ? p.de - 0.22 : p.de;
    const k = limitar((q - ini) / (p.de <= 0.03 ? 0.22 : c.lento && p.de > 0.38 ? 0.015 : 0.07));
    const s = p.ate > 1 ? 0 : limitar((q - p.ate) / (c.lento && p.ate > 0.3 ? 0.014 : 0.05));
    if (k === p.k && s === p.s) return;
    p.k = k; p.s = s;
    const on = k > 0 && s < 1;
    p.e.style.setProperty('--k', k.toFixed(3)); p.e.style.setProperty('--s', s.toFixed(3));
    if (on !== p.on) { p.on = on; p.e.classList.toggle('on', on); }
  }
}

/** Número que gira como odômetro. Só anda o algarismo que mudou. */
export function odometro(el, texto) {
  if (el.dataset.v === texto) return;
  const antes = el.dataset.v ?? '';
  el.dataset.v = texto;
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', texto);
  if (antes.length !== texto.length || !el.children.length) {
    el.replaceChildren(...[...texto].map((c) => {
      const s = document.createElement('span');
      if (/\d/.test(c)) { s.className = 'rolo'; const f = document.createElement('span'); f.textContent = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9'; f.style.setProperty('--d', 0); s.append(f); s.offsetWidth; } else { s.className = 'fixo'; s.textContent = c; }
      return s;
    }));
    el.offsetWidth; // começa do zero e gira até o valor
  }
  [...texto].forEach((c, i) => { const f = el.children[i]?.firstElementChild; if (f) f.style.setProperty('--d', c); else if (el.children[i]?.textContent !== c) el.children[i].textContent = c; });
}
