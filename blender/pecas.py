"""Construtor de peças: formas simples com chanfro, chapas, corrimãos e treliças, em metros.
Eixos da página: x = frente da Estação, y = para longe da Terra, z = estibordo."""
from math import sin, cos, pi, sqrt, hypot

CASCO, CINZA, METAL, VIDRO, OURO, CELULA, COBRE, RADIADOR = range(8)


def _norm(a):
    n = sqrt(sum(c * c for c in a)) or 1
    return tuple(c / n for c in a)


def _cruz(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _soma(*v):
    return tuple(sum(c) for c in zip(*v))


def _vezes(a, k):
    return tuple(c * k for c in a)


def base(eixo):
    """Dois vetores perpendiculares ao eixo; o primeiro aponta para cima sempre que dá."""
    e = _norm(eixo)
    up = (0, 1, 0) if abs(e[1]) < .9 else (1, 0, 0)
    d = sum(a * b for a, b in zip(up, e))
    u = _norm(tuple(a - b * d for a, b in zip(up, e)))
    return e, u, _cruz(e, u)


class Peca:
    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def malha(self, v, f, mat):
        n = len(self.v)
        self.v += [tuple(map(float, p)) for p in v]
        self.f += [tuple(i + n for i in q) for q in f]
        self.m += [mat] * len(f)
        return self

    def juntar(self, outra, de=(0, 0, 0), giro=None):
        """Copia outra peça para cá. giro = (eixo x, eixo y, eixo z) já girados."""
        g = giro or ((1, 0, 0), (0, 1, 0), (0, 0, 1))
        n = len(self.v)
        self.v += [_soma(de, _vezes(g[0], p[0]), _vezes(g[1], p[1]), _vezes(g[2], p[2])) for p in outra.v]
        self.f += [tuple(i + n for i in q) for q in outra.f]
        self.m += outra.m
        return self

    # ---------- formas
    def torno(self, perfil, de=(0, 0, 0), eixo=(1, 0, 0), seg=40, mat=CASCO, fecha=(True, True)):
        """Gira um perfil [(posição no eixo, raio), ...] em volta do eixo."""
        e, u, w = base(eixo)
        v, f = [], []
        for x, r in perfil:
            for i in range(seg):
                a = 2 * pi * i / seg
                v.append(_soma(de, _vezes(e, x), _vezes(u, r * cos(a)), _vezes(w, r * sin(a))))
        for j in range(len(perfil) - 1):
            for i in range(seg):
                k = (i + 1) % seg
                f.append((j * seg + i, j * seg + k, (j + 1) * seg + k, (j + 1) * seg + i))
        if fecha[0] and perfil[0][1] > 1e-4:
            f.append(tuple(reversed(range(seg))))
        if fecha[1] and perfil[-1][1] > 1e-4:
            f.append(tuple((len(perfil) - 1) * seg + i for i in range(seg)))
        return self.malha(v, f, mat)

    def cilindro(self, a, b, r, seg=24, mat=CASCO, ch=0, r2=None):
        d = tuple(q - p for p, q in zip(a, b)); L = sqrt(sum(c * c for c in d)); r2 = r if r2 is None else r2
        p = [(0, r - ch), (ch, r), (L - ch, r2), (L, r2 - ch)] if ch else [(0, r), (L, r2)]
        return self.torno(p, a, d, seg, mat)

    def tubo(self, pontos, r=.03, seg=5, mat=METAL):
        for a, b in zip(pontos, pontos[1:]):
            self.cilindro(a, b, r, seg, mat)
        return self

    def caixa(self, c, t, mat=CASCO, ch=.04, giro=None):
        """Caixa de tamanho t centrada em c, com as quinas chanfradas."""
        h = [q / 2 for q in t]; ch = min(ch, min(h) * .45)
        g = giro or ((1, 0, 0), (0, 1, 0), (0, 0, 1)); v, ix = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    for e in range(3):
                        q = [sx * (h[0] - (ch if e != 0 else 0)), sy * (h[1] - (ch if e != 1 else 0)), sz * (h[2] - (ch if e != 2 else 0))]
                        ix[sx, sy, sz, e] = len(v)
                        v.append(_soma(c, _vezes(g[0], q[0]), _vezes(g[1], q[1]), _vezes(g[2], q[2])))
        f = []
        for e in range(3):
            o = [(e + 1) % 3, (e + 2) % 3]
            for s in (-1, 1):
                q = []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    k = [0, 0, 0]; k[e] = s; k[o[0]] = a; k[o[1]] = b; q.append(ix[(*k, e)])
                f.append(tuple(q if s > 0 else reversed(q)))
        for e in range(3):  # arestas
            o = [(e + 1) % 3, (e + 2) % 3]
            for a in (-1, 1):
                for b in (-1, 1):
                    q = []
                    for s, face in ((-1, o[0]), (1, o[0]), (1, o[1]), (-1, o[1])):
                        k = [0, 0, 0]; k[e] = s; k[o[0]] = a; k[o[1]] = b; q.append(ix[(*k, face)])
                    f.append(tuple(q if a * b > 0 else reversed(q)))
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    q = [ix[sx, sy, sz, e] for e in range(3)]
                    f.append(tuple(q if sx * sy * sz > 0 else reversed(q)))
        return self.malha(v, f, mat)

    def viga(self, a, b, l=.12, mat=METAL):
        """Barra de seção quadrada entre dois pontos."""
        e, u, w = base(tuple(q - p for p, q in zip(a, b))); h = l / 2; v = []
        for p in (a, b):
            for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v.append(_soma(p, _vezes(u, s * h), _vezes(w, t * h)))
        return self.malha(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)], mat)

    def chapas(self, de, eixo, r, L, voltas, fila, mat=CASCO, folga=.05, esp=.05, pular=(), sub=3, desl=0.0):
        """Blindagem contra micrometeoritos: chapas curvas em volta de um cilindro, com frestas entre elas."""
        e, u, w = base(eixo); passo = L / fila
        for j in range(fila):
            for i in range(voltas):
                if (j, i) in pular or (None, i) in pular:
                    continue
                a0 = 2 * pi * (i + desl) / voltas + folga / r / 2; a1 = 2 * pi * (i + 1 + desl) / voltas - folga / r / 2
                x0, x1 = j * passo + folga / 2, (j + 1) * passo - folga / 2; v, f = [], []
                for x in (x0, x1):
                    for R in (r, r + esp):
                        for k in range(sub + 1):
                            a = a0 + (a1 - a0) * k / sub
                            v.append(_soma(de, _vezes(e, x), _vezes(u, R * cos(a)), _vezes(w, R * sin(a))))
                n = sub + 1; A, B, C, D = 0, n, 2 * n, 3 * n
                for k in range(sub):
                    f += [(B + k, B + k + 1, D + k + 1, D + k), (A + k + 1, A + k, C + k, C + k + 1)]
                    f += [(A + k, A + k + 1, B + k + 1, B + k), (C + k + 1, C + k, D + k, D + k + 1)]
                f += [(A, B, D, C), (A + sub, C + sub, D + sub, B + sub)]
                self.malha(v, f, mat)
        return self

    def corrimao(self, a, b, fora, alto=.14, r=.022):
        """Corrimão amarelo dos astronautas: dois pés e a barra."""
        n = _vezes(_norm(fora), alto); A, B = _soma(a, n), _soma(b, n)
        return self.tubo([a, A], r, 4, OURO).tubo([A, B], r, 5, OURO).tubo([B, b], r, 4, OURO)

    def corrimaos(self, de, eixo, r, L, angulos, partes=2):
        e, u, w = base(eixo)
        for ang in angulos:
            a = ang * pi / 180; n = _soma(_vezes(u, cos(a)), _vezes(w, sin(a))); p = _soma(de, _vezes(n, r))
            for k in range(partes):
                x0, x1 = L * (k + .14) / partes, L * (k + .86) / partes
                self.corrimao(_soma(p, _vezes(e, x0)), _soma(p, _vezes(e, x1)), n)
        return self

    def escotilha(self, c, fora, r=.62, mat=CINZA):
        """Anel de acoplamento com tampa, parafusos e volante."""
        self.torno([(-.02, r * 1.42), (.16, r * 1.42), (.2, r * 1.36), (.2, r * 1.16), (.12, r * 1.12), (.12, r), (.17, r * .96), (.17, r * .4), (.23, r * .36)], c, fora, 28, mat, (False, True))
        e, u, w = base(fora)
        for i in range(12):
            a = 2 * pi * i / 12; p = _soma(c, _vezes(u, r * 1.27 * cos(a)), _vezes(w, r * 1.27 * sin(a)))
            self.cilindro(_soma(p, _vezes(e, .19)), _soma(p, _vezes(e, .26)), .045, 6, METAL)
        return self

    def janela(self, c, fora, r=.28):
        self.torno([(-.01, r * 1.35), (.09, r * 1.35), (.11, r * 1.25), (.11, r)], c, fora, 20, METAL, (False, False))
        return self.torno([(.05, r), (.06, 0)], c, fora, 20, VIDRO, (False, False))

    def antena(self, c, fora, r=.6, haste=.7):
        """Antena parabólica com haste e alimentador."""
        e = _norm(fora); p = _soma(c, _vezes(e, haste)); self.tubo([c, p], .05, 6, METAL)
        self.caixa(_soma(c, _vezes(e, .1)), (.3, .3, .3), CINZA)
        n = 5; ext = [(.32 * r * (k / n) ** 2, r * k / n) for k in range(n + 1)]
        self.torno(ext + [(x - .03, q) for x, q in reversed(ext)], p, fora, 26, CASCO, (False, False))
        for i in range(3):
            a = 2 * pi * i / 3; _, u, w = base(fora)
            self.tubo([_soma(p, _vezes(e, .25 * r), _vezes(u, .85 * r * cos(a)), _vezes(w, .85 * r * sin(a))), _soma(p, _vezes(e, .85 * r))], .015, 4)
        return self.cilindro(_soma(p, _vezes(e, .78 * r)), _soma(p, _vezes(e, .95 * r)), .07, 8, CINZA)

    def chicote(self, c, d, L=1.2):
        """Antena de vareta."""
        e = _norm(d); return self.cilindro(c, _soma(c, _vezes(e, .12)), .06, 8, CINZA).tubo([c, _soma(c, _vezes(e, L))], .014, 4)

    def trelica(self, de, eixo, L, baias, larg, alto, l=.13, lado=(0, 0, 1), cima=(0, 1, 0), diag=True):
        """Viga treliçada de seção retangular."""
        e = _norm(eixo); q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; N = []
        for i in range(baias + 1):
            c = _soma(de, _vezes(e, L * i / baias)); N.append([_soma(c, _vezes(lado, s * larg / 2), _vezes(cima, t * alto / 2)) for s, t in q])
        for i, n in enumerate(N):
            for k in range(4):
                self.viga(n[k], n[(k + 1) % 4], l * .8)
                if i < baias:
                    self.viga(n[k], N[i + 1][k], l)
                    if diag:
                        a, b = (k, (k + 1) % 4) if i % 2 else ((k + 1) % 4, k); self.viga(n[a], N[i + 1][b], l * .55)
            if i in (0, baias):
                self.viga(n[0], n[2], l * .55); self.viga(n[1], n[3], l * .55)
        return self
