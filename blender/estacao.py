"""Modela a Estação Espacial peça por peça, com medidas reais (metros), e grava:
  blender/estacao-pecas.bin   as malhas; scripts/luz-da-estacao.mjs calcula a luz e gera public/models/estacao.orb
  blender/estacao.blend             a cena editável (com --blend)
Rodar:  pip install bpy && python3 blender/estacao.py
"""
import json, struct, sys
from math import sin, cos, pi
from pathlib import Path
try:
    AQUI = Path(__file__).resolve().parent
    sys.path.insert(0, str(AQUI))
    from pecas import *
except NameError:  # dentro do Blender hospedado, o construtor é colado antes deste texto
    AQUI = None

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
nx, ny, nz = (-1, 0, 0), (0, -1, 0), (0, 0, -1)
PECAS = []  # (nome, grupo, geometria, posição, giro)


def por(nome, grupo, geo, de=(0, 0, 0), giro=None):
    PECAS.append((nome, grupo, geo, de, giro or (X, Y, Z)))


# ---------------------------------------------------------------- módulos americanos, europeu e japonês
def modulo(L, r, filas, voltas, janelas=(), corr=(30, 150, 210, 330), pular=(), aneis=True):
    """Casco pressurizado ao longo de +x, começando em 0: cones nas pontas, chapas, anéis e corrimãos."""
    p = Peca(); c = .62
    p.torno([(0, 1.05), (.12, 1.12), (.16, 1.3), (c, r - .1), (L - c, r - .1), (L - .16, 1.3), (L - .12, 1.12), (L, 1.05)], seg=48, mat=CINZA)
    p.chapas((c + .06, 0, 0), X, r - .06, L - 2 * c - .12, voltas, filas, CASCO, .07, .07, pular)
    if aneis:
        for x in (c, L - c):
            p.torno([(-.09, r - .1), (-.09, r + .05), (.09, r + .05), (.09, r - .1)], (x, 0, 0), X, 48, METAL, (False, False))
    for s, x in ((1, c), (-1, L - c)):  # reforços dos cones
        for i in range(16):
            a = 2 * pi * i / 16; p.viga((x - s * .02, (r - .06) * cos(a), (r - .06) * sin(a)), (x - s * .44, 1.36 * cos(a), 1.36 * sin(a)), .06, METAL)
    p.corrimaos((c, 0, 0), X, r + .02, L - 2 * c, corr, max(2, round(L / 2.6)))
    for x, ang in janelas:
        a = ang * pi / 180; p.janela((x, (r - .02) * cos(a), (r - .02) * sin(a)), (0, cos(a), sin(a)))
    return p


def pinos(p, xs, r, angs=(90, 270), mat=METAL):
    for x in xs:  # munhões que prendiam o módulo no compartimento do ônibus espacial
        for g in angs:
            a = g * pi / 180; n = (0, cos(a), sin(a)); c = (x, r * cos(a), r * sin(a))
            p.caixa(c, (.34, .3, .34), CINZA, .04).cilindro(c, _so(c, n, .42), .085, 10, mat)
    return p


def _so(c, n, k):
    return tuple(a + b * k for a, b in zip(c, n))


def portas(p, x, r, dirs, raio=.72):
    for d in dirs:
        n = (0, *d); c = _so((x, 0, 0), n, r - .12); p.cilindro(_so((x, 0, 0), n, r - .7), c, 1.18, 32, CINZA, .05); p.escotilha(c, n, raio)
    return p


def em_volta(p, L, porta, r=2.2, colunas=(2, 3, 8, 9), raio=1.12):
    """Placas menores, corrimãos e cabos no trecho do casco em volta das portas laterais."""
    fora = [(None, i) for i in range(12) if i not in colunas]
    for a, b in ((.68, porta - raio), (porta + raio, L - .68)):
        if b - a > .35:
            p.chapas((a, 0, 0), X, r - .06, b - a, 12, max(1, round((b - a) / 1.1)), CASCO, .07, .07, fora)
    for s in (-1, 1):
        for y in (-1.02, 1.02):
            z = (r * r - y * y) ** .5; p.caixa((porta, y * 1.06, s * z * 1.0), (1.5, .16, .22), CASCO, .03).corrimao((porta - .6, y * 1.12, s * (z + .06)), (porta + .6, y * 1.12, s * (z + .06)), (0, y * .5, s))
        p.tubo([(.8, -.5, s * (r + .07)), (porta - raio, -.5, s * (r + .07)), (porta - raio * .8, -.78, s * (r + .05))], .035, 5, OURO)
        p.caixa((porta - raio - .12, .62, s * (r + .03)), (.34, .4, .16), CINZA, .03).caixa((porta + raio + .1, .55, s * (r + .02)), (.26, .5, .16), OURO, .03)
    return p


destiny = modulo(8.5, 2.13, 4, 12, [(6.3, 180)], (40, 140, 220, 320)); pinos(destiny, (2.2, 6.4), 2.13)
for z in (-1.1, 1.1):
    destiny.caixa((4.2, 2.22, z), (5.6, .16, .34), CINZA).tubo([(1, 2.32, z * .5), (7.4, 2.32, z * .5)], .05, 6)
destiny.antena((7.2, -1.5, 1.6), (0, -.7, .7), .35, .35)
por('destiny', 'destiny', destiny, (-4.25, 0, 0))

unity = modulo(5.47, 2.2, 2, 12, corr=(20, 160, 200, 340), pular=[(j, i) for j in range(2) for i in (2, 3, 8, 9)]); portas(unity, 2.75, 2.2, [(1, 0), (-1, 0), (0, 1), (0, -1)])
em_volta(unity, 5.47, 2.75)
por('unity', 'unity', unity, (-9.75, 0, 0))
pma = Peca().torno([(0, 1.2), (.25, 1.25), (.5, 1.2), (1.5, .86), (1.9, .8), (2.15, .8)], seg=36, mat=CINZA)
for i in range(6):
    a = pi * i / 3 + .2; pma.viga((.3, 1.24 * cos(a), 1.24 * sin(a)), (1.75, .86 * cos(a), .86 * sin(a)), .1, METAL)
for k in (.7, 1.05, 1.4):
    pma.torno([(-.05, 1.24 - .33 * k), (-.05, 1.3 - .33 * k), (.05, 1.3 - .33 * k), (.05, 1.24 - .33 * k)], (k, 0, 0), X, 36, METAL, (False, False))
pma.caixa((.9, .3, 1.2), (.7, .5, .4), CASCO)
por('pma1', 'unity', pma, (-9.8, 0, 0), (nx, Y, nz))

harmony = modulo(7.2, 2.2, 2, 12, corr=(20, 160, 200, 340), pular=[(j, i) for j in range(2) for i in (2, 3, 8, 9)]); portas(harmony, 4.4, 2.2, [(1, 0), (-1, 0), (0, 1), (0, -1)]); pinos(harmony, (1.6,), 2.2)
em_volta(harmony, 7.2, 4.4)
por('harmony', 'harmony', harmony, (4.35, 0, 0))
ida = Peca().juntar(pma).torno([(0, .8), (.1, .95), (.42, .95), (.5, .88), (.5, .68), (.3, .66)], (2.1, 0, 0), X, 32, CASCO, (False, False)).torno([(0, .62), (.32, .6), (.36, .54), (.36, .5), (0, .5)], (2.45, 0, 0), X, 28, METAL, (False, False))
for i in range(3):
    a = 2 * pi * i / 3 + .5; ida.malha([(2.75, .6 * cos(a - .35), .6 * sin(a - .35)), (2.75, .6 * cos(a + .35), .6 * sin(a + .35)), (3.1, .5 * cos(a), .5 * sin(a))], [(0, 1, 2), (2, 1, 0)], CASCO)
por('ida2', 'acoplagem', ida, (11.6, 0, 0))
por('ida3', 'acoplagem', ida, (8.75, 2.2, 0), (Y, nx, Z))

columbus = modulo(6.87, 2.24, 3, 12, corr=(45, 135, 225, 315)); pinos(columbus, (2, 5), 2.24, (0, 180))
for i, (h, w) in enumerate(((1.2, .9), (.8, 1.2), (1.1, .8), (.9, 1))):  # experimentos do lado de fora
    a = i * pi / 2 + .6; columbus.caixa((7.35, 1.5 * cos(a), 1.5 * sin(a)), (1, h, w), OURO if i % 2 else CASCO).viga((6.6, 1.3 * cos(a), 1.3 * sin(a)), (7.2, 1.5 * cos(a), 1.5 * sin(a)), .1)
por('columbus', 'columbus', columbus, (8.75, 0, 2.2), (Z, Y, nx))

kibo = modulo(11.2, 2.2, 5, 12, [(10.75, 60), (10.75, 300)], (30, 150, 210, 330)); pinos(kibo, (2.4, 8.4), 2.2, (0, 180))
kibo.caixa((11.3, .35, 0), (.7, 1.5, 1.7), CINZA, .08).escotilha((11.62, .35, 0), X, .5)  # câmara de ar para experimentos
por('kibo', 'kibo', kibo, (8.75, 0, -2.2), (nz, Y, X))
braco = Peca().caixa((0, 0, 0), (.6, .5, .6), CASCO).cilindro((0, 0, 0), (.5, .9, 0), .17, 12, CASCO).cilindro((.5, .9, 0), (4.6, 1.5, .3), .15, 12, CASCO).caixa((4.6, 1.5, .3), (.45, .45, .5), CINZA).cilindro((4.6, 1.5, .3), (7.6, .4, 1.1), .13, 12, CASCO).caixa((7.7, .35, 1.12), (.5, .4, .4), OURO)
por('braco_kibo', 'kibo', braco, (8.2, 1.2, -13.6), (nz, Y, X))
elm = Peca().torno([(0, 1.1), (.3, 2.05), (3.4, 2.05), (3.9, 1.2), (3.95, .5)], seg=44, mat=CINZA).chapas((.36, 0, 0), X, 2.08, 3, 10, 2, CASCO, .08, .07).escotilha((3.92, 0, 0), X, .5).corrimaos((.3, 0, 0), X, 2.16, 3.1, (0, 90, 180, 270), 1)
por('elm', 'kibo', elm, (8.75, 2.2, -9.4), (Y, nx, Z))
ef = Peca().caixa((2.6, 0, 0), (5.2, 3.8, 5), CASCO, .12)
for i in range(4):
    for s in (-1, 1):
        ef.caixa((.9 + i * 1.22, .2, s * 2.95), (.9, 1.3, 1.1), OURO if (i + s) % 3 == 0 else CASCO).escotilha((.9 + i * 1.22, .2, s * 2.45), (0, 0, s), .26)
ef.caixa((5.5, .3, 1.2), (.7, 1.5, 1.4), CASCO).caixa((5.5, .3, -1.1), (.7, 1.8, 1.2), CINZA).trelica((.3, 1.95, -1.6), X, 4.6, 4, 1, .5, .07).trelica((.3, 1.95, 1.6), X, 4.6, 4, 1, .5, .07).antena((3.4, 2.1, 0), Y, .5, .6)
por('ef', 'kibo_ef', ef, (8.75, -.4, -14.1), (nz, Y, X))

quest = Peca().torno([(0, 1.05), (.3, 1.9), (2.9, 1.9), (3.35, 1), (3.5, .82), (5.6, .82), (5.75, .7)], seg=44, mat=CINZA).chapas((.36, 0, 0), X, 1.93, 2.5, 10, 2, CASCO, .07, .07).chapas((3.6, 0, 0), X, .84, 1.9, 6, 2, CASCO, .06, .05).escotilha((5.72, 0, 0), X, .48)
for i in range(4):
    a = pi / 4 + i * pi / 2; quest.cilindro((1, 2.45 * cos(a), 2.45 * sin(a)), (2.3, 2.45 * cos(a), 2.45 * sin(a)), .42, 16, CASCO, .14)  # tanques de oxigênio e nitrogênio
    quest.viga((1.6, 1.9 * cos(a), 1.9 * sin(a)), (1.6, 2.2 * cos(a), 2.2 * sin(a)), .14)
quest.corrimaos((3.6, 0, 0), X, .9, 1.9, (45, 135, 225, 315), 1).corrimaos((.3, 0, 0), X, 2, 2.6, (0, 90, 180, 270), 1)
por('quest', 'quest', quest, (-7, 0, 2.2), (Z, Y, nx))

tranq = modulo(6.7, 2.2, 2, 12, corr=(45, 135, 225, 315), pular=[(j, i) for j in range(2) for i in (2, 3, 8, 9)] + [(1, 5), (1, 6)]); portas(tranq, 4.6, 2.2, [(-1, 0), (0, 1), (0, -1)]); pinos(tranq, (1.7,), 2.2)
em_volta(tranq, 6.7, 4.6)
por('tranquility', 'tranquility', tranq, (-7, 0, -2.2), (nz, Y, X))
cup = Peca().torno([(0, 1.18), (.25, 1.48), (.62, 1.48)], seg=36, mat=CASCO)
for i in range(6):  # as sete janelas da cúpula, com as tampas abertas
    a = 2 * pi * i / 6; b = a + pi / 3; q = lambda R, t, x: (x, R * cos(t), R * sin(t)); A, B, C, D = q(1.44, a, .62), q(1.44, b, .62), q(.68, b, 1.32), q(.68, a, 1.32)
    cup.malha([A, B, C, D], [(0, 1, 2, 3)], CINZA); m = lambda s, t: tuple((A[k] * (1 - s) + B[k] * s) * (1 - t) + (D[k] * (1 - s) + C[k] * s) * t for k in range(3)); n = (0.7, cos(a + pi / 6) * .72, sin(a + pi / 6) * .72)
    cup.malha([_so(m(s, t), n, .025) for s, t in ((.13, .12), (.87, .12), (.8, .88), (.2, .88))], [(0, 1, 2, 3)], VIDRO)
    for P, Q in ((A, B), (B, C), (C, D)):
        cup.viga(P, Q, .09, METAL)
    h = (cos(a + pi / 6), sin(a + pi / 6)); c = (.72, 1.36 * h[0], 1.36 * h[1]); g = (n, (0, -h[1], h[0]), (-.72, .7 * h[0], .7 * h[1])); cup.caixa(_so(c, (.12, h[0], h[1]), .62), (.07, 1.25, .95), CASCO, .02, ((.55, .83 * h[0], .83 * h[1]), (0, -h[1], h[0]), (-.83, .55 * h[0], .55 * h[1])))
cup.torno([(1.3, .7), (1.38, .68), (1.4, .58)], (0, 0, 0), X, 28, METAL, (False, False)).torno([(1.37, .58), (1.38, 0)], (0, 0, 0), X, 28, VIDRO, (False, False)).caixa((1.75, .95, .3), (.06, 1.25, 1.25), CASCO, .02, ((.8, .6, 0), (-.6, .8, 0), Z))
por('cupula', 'cupula', cup, (-7, -2.2, -6.8), (ny, X, nz))
pmm = modulo(6.6, 2.2, 3, 12, corr=(45, 135, 225, 315)); pinos(pmm, (1.8, 4.8), 2.2)
por('leonardo', 'leonardo', pmm, (-4.8, 0, -6.8))
beam = Peca().torno([(0, 1), (.25, 1.05)], seg=36, mat=METAL)
beam.torno([(.25 + 3.2 * t, .95 + .66 * sin(pi * min(1, max(0, t)) ** .8) ** .55 + .035 * cos(t * 34)) for t in [i / 26 for i in range(27)]], seg=40, mat=CASCO).torno([(3.4, .9), (3.75, .9), (3.8, .8)], seg=32, mat=METAL)
for i in range(8):
    a = 2 * pi * i / 8; beam.tubo([(.3, 1.02 * cos(a), 1.02 * sin(a)), (1, 1.62 * cos(a), 1.62 * sin(a)), (2.6, 1.64 * cos(a), 1.64 * sin(a)), (3.4, 1 * cos(a), 1 * sin(a))], .03, 4, OURO)
por('beam', 'beam', beam, (-9.2, 0, -6.8), (nx, Y, nz))
bishop = Peca().torno([(0, 1.05), (.2, 1.1), (1.5, 1.1), (1.85, .75), (1.9, .3)], seg=32, mat=CASCO).corrimaos((.2, 0, 0), X, 1.12, 1.3, (0, 60, 120, 180, 240, 300), 1).caixa((1.1, 1.3, 0), (.7, .4, .5), OURO)
por('bishop', 'bishop', bishop, (-7, 0, -8.95), (nz, Y, X))

# ---------------------------------------------------------------- segmento russo
def asa_russa(L, larg, n, dobr=False):
    p = Peca().tubo([(0, 0, 0), (L, 0, 0)], .06, 6); q = L * .9 / n
    for i in range(n):
        p.caixa((L * .1 + q * (i + .5), 0, 0), (q * .95, .05, larg), CELULA, .015).viga((L * .1 + q * i, .05, -larg / 2), (L * .1 + q * i, .05, larg / 2), .05)
    return p


zarya = Peca().torno([(0, .95), (.35, 1.02), (1.05, 1.9), (1.3, 2.02), (6.9, 2.02), (7.2, 1.55), (7.5, 1.45), (11.2, 1.45), (11.6, 1.2), (12.3, .95), (12.56, .9)], seg=44, mat=CINZA)
zarya.chapas((1.36, 0, 0), X, 2.04, 5.4, 10, 4, CASCO, .08, .06).chapas((7.6, 0, 0), X, 1.47, 3.5, 8, 3, CASCO, .08, .06)
for i in range(16):  # tanques de combustível em volta do trecho estreito
    a = 2 * pi * (i + .5) / 16; R = 1.82; k = i % 2; zarya.cilindro((7.55 + k * .15, R * cos(a), R * sin(a)), (9.2 + k * 1.5, R * cos(a), R * sin(a)), .2, 10, OURO if k else CASCO, .1)
zarya.corrimaos((1.3, 0, 0), X, 2.1, 5.6, (0, 60, 120, 180, 240, 300), 2).chicote((1.2, 1.7, 0), (-.4, 1, 0)).chicote((1.2, -1.7, .4), (-.4, -1, 0)).antena((6.4, 1.5, 1.4), (.2, .7, .7), .34, .3)
zasas = Peca()  # separadas do casco: subiram dobradas dentro da coifa
for s in (-1, 1):
    zarya.caixa((4.4, .2, s * 2.2), (1.2, .8, .5), CASCO); zasas.juntar(asa_russa(3.2, 2.6, 4), (4.4, .2, s * 2.35), ((0, 0, s), Y, (-s, 0, 0)))
por('zarya', 'zarya', zarya, (-24.5, 0, 0)); por('zarya_asas', 'zarya', zasas, (-24.5, 0, 0))

zvezda = Peca().torno([(0, 1.15), (.2, 2.05), (.5, 2.12), (7.3, 2.12), (8.4, 1.5), (8.7, 1.45), (11.1, 1.45), (11.5, 1.1), (11.7, 1.15), (12.4, 1.15), (13.1, .9)], seg=48, mat=CINZA)
zvezda.chapas((.56, 0, 0), X, 2.14, 6.6, 12, 5, CASCO, .08, .06, [(2, 6), (3, 6)]).chapas((8.75, 0, 0), X, 1.47, 2.3, 8, 2, CASCO, .08, .06)
zvezda.corrimaos((.6, 0, 0), X, 2.2, 6.4, (15, 75, 135, 225, 285, 345), 3).janela((4.4, -2.1, 0), ny, .34).janela((3.2, -2.1, .5), ny, .2).janela((5.6, -2.1, -.5), ny, .2)
for i in range(4):
    a = pi / 4 + i * pi / 2; zvezda.cilindro((-.15, 1.75 * cos(a), 1.75 * sin(a)), (-.5, 1.85 * cos(a), 1.85 * sin(a)), .12, 10, METAL, 0, .22).caixa((.7, 2.25 * cos(a), 2.25 * sin(a)), (.8, .5, .5), CASCO)
zvezda.antena((1.2, 2.1, .4), (-.2, 1, .1), .55, .9).antena((2.6, 2.1, -.7), (0, 1, -.3), .34, .5).chicote((10, 1.4, 0), Y).chicote((10, -1.4, .3), ny).escotilha((13, 0, 0), X, .45).torno([(-.4, .8), (-.4, 1), (0, 1.05)], seg=32, mat=METAL)
for s in (-1, 1):
    zvezda.caixa((3.6, 0, s * 2.3), (.9, .7, .6), CASCO).juntar(asa_russa(12.4, 3.3, 9), (3.6, 0, s * 2.45), ((0, 0, s), Y, (-s, 0, 0)))
por('zvezda', 'zvezda', zvezda, (-37.6, 0, 0))

mini = Peca().torno([(0, .85), (.3, 1.2), (.6, 1.25), (3.2, 1.25), (3.55, .9), (4.05, .85)], seg=36, mat=CASCO).chapas((.7, 0, 0), X, 1.27, 2.4, 8, 2, OURO, .06, .05).escotilha((4, 0, 0), X, .5).corrimaos((.6, 0, 0), X, 1.34, 2.6, (45, 135, 225, 315), 1).janela((1.9, 0, 1.22), Z, .16).chicote((3.3, 1.1, 0), (.5, 1, 0), .9).caixa((1.5, 1.45, 0), (.9, .35, .5), CASCO)
por('poisk', 'poisk', mini, (-26.8, 1.3, 0), (Y, nx, Z))
rassvet = Peca().torno([(0, .85), (.35, 1.15), (5.2, 1.15), (5.6, .85), (6, .82)], seg=36, mat=CASCO).chapas((.5, 0, 0), X, 1.17, 4.5, 8, 4, CASCO, .06, .05).escotilha((5.95, 0, 0), X, .5).corrimaos((.4, 0, 0), X, 1.24, 4.8, (0, 90, 180, 270), 2).caixa((2.6, 1.55, 0), (2.4, .7, 1), CINZA).caixa((3.2, -1.5, 0), (1.6, .6, 1.3), CASCO).trelica((1, 1.3, .9), X, 3, 3, .4, .4, .05)
por('rassvet', 'rassvet', rassvet, (-13.6, -1.2, 0), (ny, X, Z))

nauka = Peca().torno([(0, .9), (.4, 1.15), (1, 1.45), (4.6, 1.45), (5, 1.5), (5.8, 2.1), (11.6, 2.1), (12.2, 1.4), (13, .95)], seg=48, mat=CINZA)
nauka.chapas((5.9, 0, 0), X, 2.12, 5.6, 12, 4, CASCO, .08, .06).chapas((1.1, 0, 0), X, 1.47, 3.4, 8, 3, CASCO, .08, .06).corrimaos((5.8, 0, 0), X, 2.2, 5.8, (20, 70, 160, 200, 250, 340), 2)
for i in range(6):
    a = 2 * pi * i / 6 + .5; nauka.cilindro((5.2, 2.2 * cos(a), 2.2 * sin(a)), (7.2, 2.35 * cos(a), 2.35 * sin(a)), .24, 12, OURO, .1)
for s in (-1, 1):
    nauka.caixa((7.6, 0, s * 2.3), (.9, .8, .6), CASCO).juntar(asa_russa(9.6, 3, 8), (7.6, 0, s * 2.45), ((0, 0, s), Y, (-s, 0, 0)))
nauka.cilindro((6.4, 2.35, .6), (10.6, 2.5, .6), .13, 10, CASCO).cilindro((10.6, 2.5, .6), (6.6, 2.75, .2), .13, 10, CASCO).caixa((10.6, 2.6, .5), (.5, .5, .6), CINZA).caixa((6.4, 2.4, .6), (.4, .5, .5), CINZA)  # braço europeu dobrado
nauka.trelica((8.4, -2.3, -.9), X, 2.8, 3, 1.4, .5, .07).antena((11, -1.9, .9), (.2, -1, .4), .35, .4)
por('nauka', 'nauka', nauka, (-35.4, -2.2, 0), (ny, X, Z))
prichal = Peca().torno([(0, .85), (.55, .9)] + [(2.2 - 1.62 * cos(t), 1.62 * sin(t)) for t in [.62 + i * (pi - 1.24) / 12 for i in range(13)]] + [(3.9, .9), (4.4, .85)], seg=40, mat=CASCO).escotilha((4.35, 0, 0), X, .5)
for i in range(4):
    a = i * pi / 2; n = (0, cos(a), sin(a)); prichal.cilindro(_so((2.2, 0, 0), n, 1.3), _so((2.2, 0, 0), n, 1.8), .8, 28, CINZA, .05).escotilha(_so((2.2, 0, 0), n, 1.78), n, .46)
prichal.corrimaos((1.4, 0, 0), X, 1.62, 1.6, (45, 135, 225, 315), 1)
por('prichal', 'prichal', prichal, (-35.4, -15.2, 0), (ny, X, Z))

soyuz = Peca().torno([(0, .4), (.15, .7), (.5, .95)] + [(1.5 - 1.12 * cos(t), 1.12 * sin(t)) for t in [.7 + i * .16 for i in range(12)]] + [(2.7, .75), (3, .8), (3.4, 1), (4.7, 1.1), (4.9, 1.12), (6.6, 1.35), (7, 1.36), (7.1, 1)], seg=36, mat=CINZA).cilindro((7, 0, 0), (7.35, 0, 0), .3, 16, METAL, 0, .42)
soyuz.chapas((4.95, 0, 0), X, 1.2, 1.5, 10, 2, CASCO, .06, .1).chapas((3.45, 0, 0), X, 1.03, 1.2, 8, 1, OURO, .06, .06).torno([(-.06, 1.1), (-.06, 1.2), (.06, 1.2), (.06, 1.1)], (4.82, 0, 0), X, 36, METAL, (False, False)).janela((1.5, 0, 1.1), Z, .16).caixa((1.5, 1.25, .2), (.7, .25, .5), CASCO)
for i in range(8):
    a = 2 * pi * i / 8; soyuz.cilindro((6.9, 1.2 * cos(a), 1.2 * sin(a)), (7.2, 1.28 * cos(a), 1.28 * sin(a)), .06, 8, METAL)
for s in (-1, 1):
    soyuz.juntar(asa_russa(4.4, 1.3, 4), (5.9, 0, s * 1.2), ((0, 0, s), Y, (-s, 0, 0)))
soyuz.antena((1.2, 1, 0), (0, 1, 0), .25, .3).chicote((3.4, 1, 0), (.2, 1, 0), .8)
por('soyuz', 'naves', soyuz, (-13.6, -7.25, 0), (ny, X, Z))
por('progress', 'naves', soyuz, (-38, 0, 0), (nx, Y, nz))

# ---------------------------------------------------------------- viga principal (eixo z, centro em y = 5)
VY = 5.0
def trecho(L, baias, caixas, l=.15):
    """Trecho da viga ao longo de +z: longarinas, diagonais, eletrônica, trilhos e cabos."""
    p = Peca().trelica((0, 0, 0), Z, L, baias, 4.2, 3.6, l, X)
    for x in (-.75, .75):  # trilhos do carrinho
        p.viga((2.25, .35 + x * .9, 0), (2.25, .35 + x * .9, L), .13)
    for x, y, z, a, b, c, m in caixas:
        p.caixa((x, y, z), (a, b, c), m, .05)
    for k, (x, y) in enumerate(((-1.5, 1.95), (-1.2, 1.95), (1.3, -1.95), (.9, 1.95), (1.15, 1.95))):
        p.tubo([(x, y, .1), (x, y, L - .1)], .045, 5, METAL if k % 2 else OURO)
    for z in [L * (i + .5) / baias for i in range(baias)]:
        p.corrimao((-2.12, -.6, z - .4), (-2.12, -.6, z + .4), nx).corrimao((.2, 1.86, z - .45), (.2, 1.86, z + .45), Y)
    return p


def eletr(L, n, sem):
    r = []; k = sem
    for i in range(n):
        k = (k * 16807) % 2147483647; a = k / 2147483647; k = (k * 16807) % 2147483647; b = k / 2147483647
        r.append(((-1) ** i * (.5 + a), -1.1 + b * 1.6, L * (i + .5) / n, .9 + a * .9, .7 + b, 1 + a * .9, (CASCO, CINZA, OURO, CASCO)[i % 4]))
    return r


s0 = trecho(13.4, 6, eletr(13.4, 9, 7)); s0.cilindro((1.2, 1.9, 6), (1.2, 3, 6), .14, 10, METAL).cilindro((1.2, 1.9, 7.4), (1.2, 3, 7.4), .14, 10, METAL).caixa((1.2, 3.05, 6), (.5, .2, .5), CASCO).caixa((1.2, 3.05, 7.4), (.5, .2, .5), CASCO)
for x in (-1.6, 1.6):  # pernas que prendem a viga no Destiny
    for z in (5, 8.4):
        s0.viga((x, -1.8, z), (x * 1.1, -2.95, 6.7 + (z - 6.7) * .55), .17)
por('s0', 'viga0', s0, (0, VY, -6.7))
t1 = trecho(13.7, 6, eletr(13.7, 8, 31)); t1.antena((-1.4, -2, 3), (-.3, -1, 0), .7, .9)
t1.cilindro((-1, 0, 6.6), (-3, 0, 6.6), .5, 20, METAL, .06).caixa((-3.1, 0, 6.85), (.5, 1.2, 9.6), CASCO, .06)
por('s1', 'viga1', t1, (0, VY, 6.85)); por('p1', 'viga1', t1, (0, VY, -6.85), (nx, Y, nz))


def junta(p, z, r=1.75):
    """Junta giratória que mantém as asas viradas para o Sol."""
    p.torno([(-.55, r - .3), (-.55, r), (-.2, r), (-.2, r - .12), (.2, r - .12), (.2, r), (.55, r), (.55, r - .3)], (0, 0, z), Z, 48, CINZA, (False, False))
    for i in range(24):
        a = 2 * pi * i / 24; p.viga((r * sin(a) * .93, r * cos(a) * .93, z - .5), (r * sin(a) * .93, r * cos(a) * .93, z + .5), .1, METAL)
    for i in range(6):
        a = 2 * pi * i / 6; p.viga((1.4 * sin(a), 1.4 * cos(a), z), (0, 0, z), .12)
    return p


t3 = Peca().juntar(trecho(3.6, 2, [(-.6, .2, 1.2, 1.6, 1, 1.4, CASCO), (.8, -.5, 2.4, 1.2, .9, 1, OURO)])); junta(t3, 4.4)
t3.juntar(Peca().trelica((0, 0, 0), Z, 8.5, 4, 3, 2.7, .14, X), (0, 0, 5.2)).caixa((0, .2, 7.2), (2, 1.5, 2.2), CASCO).caixa((0, -.4, 10.6), (1.7, 1.6, 2.6), CINZA)
for x in (-1.75, 1.75):
    t3.cilindro((x * .7, 0, 11.6), (x, 0, 11.6), .85, 24, METAL, .06)
por('s3', 'viga34', t3, (0, VY, 20.7)); por('p3', 'viga34p', t3, (0, VY, -20.7), (nx, Y, nz))
t5 = Peca().trelica((0, 0, 0), Z, 3.4, 2, 2.6, 2.4, .13, X).caixa((0, 0, 1.7), (1.4, 1, 1.4), CASCO)
por('s5', 'viga5', t5, (0, VY, 34.1)); por('p5', 'viga5', t5, (0, VY, -34.1), (nx, Y, nz))
t6 = Peca().trelica((0, 0, 0), Z, 13.4, 6, 2.8, 2.6, .14, X).caixa((0, .2, 3), (1.9, 1.5, 3), CASCO).caixa((.2, -.2, 7.2), (1.6, 1.4, 2.2), OURO).caixa((0, 0, 12.7), (2.2, 2, 1.1), CINZA)
for x in (-1.7, 1.7):
    t6.cilindro((x * .7, 0, 11.2), (x, 0, 11.2), .85, 24, METAL, .06)
por('s6', 'viga6', t6, (0, VY, 37.5)); por('p6', 'p6', t6, (0, VY, -37.5), (nx, Y, nz))
z1 = Peca().trelica((0, 0, 0), Y, 2.4, 2, 3, 3, .14, X, Z).caixa((0, 1.2, 0), (2.4, 1.5, 2.2), CASCO).antena((1.5, 1.8, .6), (.8, .5, .3), .9, .9).torno([(0, .6), (.6, .6), (.7, .5)], (-.4, 2.4, .7), Y, 24, CASCO).torno([(0, .6), (.6, .6), (.7, .5)], (-.4, 2.4, -.7), Y, 24, CASCO)
por('z1', 'z1', z1, (-7, 2.2, 0))


# ---------------------------------------------------------------- asas solares e radiadores
def manta(L, larg, dobras, mat=CELULA):
    """Painel dobrável: as dobras em leve zigue-zague, com a moldura e as dobradiças."""
    v, f = [], []
    for i in range(dobras + 1):
        for z in (-larg / 2, larg / 2):
            v.append((L * i / dobras, .035 * (-1) ** i, z))
    for i in range(dobras):
        f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    p = Peca().malha(v, f, mat).malha([(a, b - .03, c) for a, b, c in v], [tuple(reversed(q)) for q in f], COBRE)
    for z in (-larg / 2, larg / 2):
        p.tubo([(0, .03, z), (L, .03, z)], .025, 4)
    for i in range(1, 7):
        p.viga((L * i / 7, .05, -larg / 2), (L * i / 7, .05, larg / 2), .05, METAL)
    return p


asa = Peca().cilindro((0, 0, 0), (1, 0, 0), .42, 16, METAL, .05).torno([(.6, .62), (2.3, .62), (2.4, .5)], seg=20, mat=CINZA)
asa.trelica((2.3, 0, 0), X, 31.8, 26, .72, .72, .05, Z, Y, True).juntar(manta(31.4, 4.55, 40), (2.6, .1, -2.78)).juntar(manta(31.4, 4.55, 40), (2.6, .1, 2.78))
asa.caixa((2.35, 0, 0), (.4, .36, 10.4), CASCO, .05).caixa((34.2, .05, 0), (.34, .22, 10.4), CASCO, .04)
for z in (-4.4, -1.2, 1.2, 4.4):
    asa.caixa((2.35, .24, z), (.55, .2, .5), CINZA)
irosa = Peca().juntar(manta(18.2, 5.4, 26), (1, 0, 0)).cilindro((.7, 0, -2.9), (.7, 0, 2.9), .2, 14, CASCO, .04).caixa((19.3, 0, 0), (.24, .2, 5.9), CASCO, .03)
for z in (-2.95, 2.95):
    irosa.cilindro((.7, 0, z), (19.3, 0, z), .1, 8, METAL)
irosa.viga((.7, -.1, -1), (.2, -1, -.3), .1).viga((.7, -.1, 1), (.2, -1, .3), .1)
for s, zc, g4, g6 in ((1, 32, 'asas_s4', 'asas_s6'), (-1, -32, 'asas_p4', 'asas_p6')):
    for x in (1, -1):
        eixo = ((x, 0, 0), Y, (0, 0, x))
        por(f'asa_{"s" if s > 0 else "p"}4_{"a" if x > 0 else "b"}', g4, asa, (1.75 * x, VY, zc), eixo)
        por(f'asa_{"s" if s > 0 else "p"}6_{"a" if x > 0 else "b"}', g6, asa, (1.7 * x, VY, s * 48.9), eixo)
for n, x, z in (('1', 1, -32), ('2', -1, -48.9), ('3', 1, 32), ('4', -1, 48.9), ('5', 1, -48.9), ('6', -1, 32)):
    por('irosa' + n, 'irosa', irosa, (3 * x, VY + 1.05, z), ((x, 0, 0), Y, (0, 0, x)))


def radiador(L, larg, n):
    p = Peca(); q = L / n
    for i in range(n):
        p.caixa((q * (i + .5), .05 * (-1) ** i, 0), (q * .96, .07, larg), RADIADOR, .02)
        for z in (-larg * .32, 0, larg * .32):
            p.viga((q * (i + .06), .05 * (-1) ** i + .05, z), (q * (i + .94), .05 * (-1) ** i + .05, z), .035, CASCO)
    for s in (-1, 1):  # pantógrafo que abre o radiador
        for i in range(n):
            p.viga((q * i, -.1, s * larg * .42), (q * (i + 1), -.42 if i % 2 else -.1, s * larg * .42), .06).viga((q * i, -.42 if i % 2 else -.1, s * larg * .42), (q * (i + 1), -.1, s * larg * .42), .06)
    return p.caixa((-.15, 0, 0), (.4, .4, larg * .9), CINZA)


grande, pequeno = radiador(22, 3.15, 8), radiador(12.6, 3.1, 7)
incl = ((-.985, -.174, 0), (-.174, .985, 0), nz)
for s in (1, -1):
    for i in (-1, 0, 1):
        por(f'rad_{"s" if s > 0 else "p"}{i + 2}', 'radiadores', grande, (-3.4, VY, s * 13.5 + i * 3.4), incl)
for n, g, z, x in (('s4', 'viga34', 25.9, 1), ('p4', 'viga34p', -25.9, 1), ('s6', 'viga6', 43, 1), ('p6', 'p6', -43, 1)):
    por('rad_' + n, g, pequeno, (0, VY - 1.5, z), (ny, X, Z))

# ---------------------------------------------------------------- braço, robô, carrinho e experimentos
canad = Peca().cilindro((0, 0, 0), (0, .7, 0), .3, 16, METAL, .04).caixa((0, .95, 0), (.62, .5, .62), CASCO, .06).cilindro((.1, 1.1, 0), (6.9, 4.9, 1), .2, 16, CASCO, .03)
canad.caixa((7, 5, 1), (.7, .75, .75), CINZA, .08).cilindro((7, 5, 1), (13.1, 1.4, 3.2), .2, 16, CASCO, .03).caixa((13.2, 1.35, 3.25), (.62, .6, .6), CASCO, .06).cilindro((13.3, 1.2, 3.3), (13.5, .2, 3.4), .26, 16, METAL, .04).torno([(0, .3), (.4, .34), (.5, .3)], (13.5, .2, 3.4), ny, 16, CASCO)
for t in (.18, .4, .62, .84):
    canad.torno([(-.12, .2), (-.12, .25), (.12, .25), (.12, .2)], (.1 + 6.8 * t, 1.1 + 3.8 * t, t), (6.8, 3.8, 1), 16, OURO, (False, False)).torno([(-.12, .2), (-.12, .25), (.12, .25), (.12, .2)], (7 + 6.1 * t, 5 - 3.6 * t, 1 + 2.2 * t), (6.1, -3.6, 2.2), 16, OURO, (False, False))
canad.caixa((3.4, 3.35, .5), (.4, .3, .3), CINZA).caixa((10, 3.55, 2.1), (.4, .3, .3), CINZA)
por('canadarm', 'canadarm', canad, (2.7, VY + .6, 1.4))
carr = Peca().caixa((0, 0, 0), (.6, 2.4, 3.4), CASCO, .08).caixa((.4, .5, .9), (.5, .9, .9), CINZA).caixa((.4, .3, -.9), (.5, 1.1, .9), OURO).trelica((.1, -1.2, -1.7), Z, 3.4, 3, .5, .4, .06, X)
por('carrinho', 'canadarm', carr, (2.65, VY - .2, 1.4))
dex = Peca().caixa((0, 0, 0), (.9, 2.4, .8), CASCO, .08).caixa((0, 1.45, 0), (1.1, .5, 1.9), CINZA)
for s in (-1, 1):
    dex.cilindro((0, 1.45, s), (.7, .5, s * 1.5), .12, 10, CASCO).caixa((.7, .5, s * 1.5), (.3, .3, .3), CINZA).cilindro((.7, .5, s * 1.5), (1.5, -.9, s * 1.1), .1, 10, CASCO).caixa((1.55, -1, s * 1.1), (.3, .5, .3), OURO)
por('dextre', 'canadarm', dex, (2.9, VY + .4, -4.2))
ams = Peca().torno([(0, 1.5), (.3, 1.85), (2.3, 1.85), (2.6, 1.4)], seg=16, mat=CASCO).torno([(2.6, 1.3), (3.2, 1.25), (3.3, 1)], seg=24, mat=OURO).trelica((.2, 0, 0), X, 2.2, 2, 3.9, 3.9, .12, Z, Y)
for s in (-1, 1):
    ams.caixa((1.4, 0, s * 2.35), (2.3, 2.6, .12), RADIADOR, .02)
por('ams', 'ams', ams, (0, VY + 2.1, 22.4), (Y, X, nz))
elc = Peca().caixa((0, 0, 0), (4.4, .22, 3.6), CASCO, .05).trelica((-2, -.45, -1.2), X, 4, 4, .7, .6, .07).trelica((-2, -.45, 1.2), X, 4, 4, .7, .6, .07)
for i, (x, z, a, b, c, m) in enumerate(((-1.5, -1, 1, 1.1, 1.2, CASCO), (0, -1.1, 1.2, .7, .9, OURO), (1.5, -.9, .9, 1.3, 1.2, CINZA), (-1.4, 1, 1.1, .8, 1, CINZA), (.1, 1, .9, 1.5, .9, CASCO), (1.5, 1.1, 1, .6, .9, OURO))):
    elc.caixa((x, .11 + b / 2, z), (a, b, c), m, .06)
for n, z, y in (('1', -23, -1), ('2', 25.6, 1), ('3', -23, 1), ('4', 22.6, -1)):
    por('elc' + n, 'ams', elc, (0, VY + y * 2.7, z), (X, (0, y, 0), (0, 0, y)))

# ---------------------------------------------------------------- foguete que leva o primeiro módulo (só no desenho técnico)
def coifa(meia):
    p = Peca(); seg = 20; perf = [(-10, 2.85), (6.2, 2.85), (8, 2.5), (9.8, 1.7), (11.2, .75), (11.7, .12)]; v, f = [], []
    for x, r in perf:
        for i in range(seg + 1):
            a = pi * i / seg + (0 if meia else pi); v.append((x, r * cos(a), r * sin(a)))
    n = seg + 1
    for j in range(len(perf) - 1):
        for i in range(seg):
            f.append((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i))
    p.malha(v, f, CASCO).malha([(a, b * .97, c * .97) for a, b, c in v], [tuple(reversed(q)) for q in f], CINZA)
    for x in (-8, -5, -2, 1, 4):
        for i in range(8):
            a, b = [pi * (i + k) / 8 + (0 if meia else pi) for k in (0, 1)]; p.viga((x, 2.88 * cos(a), 2.88 * sin(a)), (x, 2.88 * cos(b), 2.88 * sin(b)), .07)
    return p


por('coifa_a', 'foguete', coifa(True), (-18.3, 0, 0)); por('coifa_b', 'foguete', coifa(False), (-18.3, 0, 0))
est = Peca().torno([(-26, 1.6), (-25.5, 2.05), (-.6, 2.05), (0, 2.8)], seg=40, mat=CINZA).chapas((-24.5, 0, 0), X, 2.06, 23.4, 10, 7, CASCO, .1, .05)
for i in range(8):
    a = 2 * pi * i / 8; est.tubo([(-25, 2.12 * cos(a), 2.12 * sin(a)), (-1, 2.12 * cos(a), 2.12 * sin(a))], .06, 5)
for i in range(4):
    a = pi / 4 + i * pi / 2; est.cilindro((-26, .95 * cos(a), .95 * sin(a)), (-27.6, 1.05 * cos(a), 1.05 * sin(a)), .35, 20, METAL, 0, .7)
por('estagio', 'foguete', est, (-28.6, 0, 0))

# ---------------------------------------------------------------- ordem de chegada
ORDEM = ['zarya', 'unity', 'zvezda', 'z1', 'p6', 'asas_p6', 'destiny', 'canadarm', 'quest', 'viga0', 'viga1', 'radiadores', 'viga34p', 'asas_p4', 'viga5', 'viga34', 'asas_s4', 'harmony', 'columbus', 'kibo', 'viga6', 'asas_s6', 'kibo_ef', 'poisk', 'tranquility', 'cupula', 'rassvet', 'leonardo', 'ams', 'beam', 'acoplagem', 'bishop', 'irosa', 'nauka', 'prichal', 'naves', 'foguete']


def gravar():
    import bpy
    from array import array
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cores = [('casco', (.78, .77, .74), .05, .5), ('casco_cinza', (.42, .42, .43), .25, .45), ('metal', (.55, .54, .52), .7, .35), ('vidro', (.02, .03, .05), .2, .08), ('manta_ouro', (.72, .48, .18), .8, .38), ('celula_solar', (.022, .032, .12), .35, .28), ('verso_cobre', (.62, .27, .09), .45, .42), ('radiador', (.88, .88, .87), 0, .38)]
    mats = []
    for n, c, me, ro in cores:
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ro; m.diffuse_color = (*c, 1); mats.append(m)
    malhas = {}
    for nome, grupo, geo, de, g in PECAS:
        if id(geo) not in malhas:
            me = bpy.data.meshes.new('GEO_' + nome); me.from_pydata([(x, -z, y) for x, y, z in geo.v], [], geo.f)
            for m in mats:
                me.materials.append(m)
            me.polygons.foreach_set('material_index', geo.m); me.validate(); me.shade_smooth(); me.set_sharp_from_angle(angle=.62); me.update(); malhas[id(geo)] = me
        col = bpy.data.collections.get(grupo) or bpy.data.collections.new(grupo)
        if col.name not in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.link(col)
        o = bpy.data.objects.new('ISS_' + nome, malhas[id(geo)]); col.objects.link(o)
        c = lambda v: (v[0], -v[2], v[1])
        ex, ey, ez = c(g[0]), tuple(-q for q in c(g[2])), c(g[1]); p = c(de)
        from mathutils import Matrix
        o.matrix_world = Matrix(((ex[0], ey[0], ez[0], p[0]), (ex[1], ey[1], ez[1], p[1]), (ex[2], ey[2], ez[2], p[2]), (0, 0, 0, 1)))
    return malhas


def exportar(malhas, saida):
    """Formato próprio: cada geometria uma vez só, em 16 bits; as peças são cópias posicionadas."""
    import numpy as np
    geos, corpo, pos = [], [], {}
    tam = 0
    for chave, me in malhas.items():
        me.calc_loop_triangles(); nt = len(me.loop_triangles); li = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', li)
        lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        nn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nn); nn = nn.reshape(-1, 3)
        pm = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', pm)
        P = co[lv[li]]; N = nn[li]; P = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1); N = np.stack([N[:, 0], N[:, 2], -N[:, 1]], 1)
        lo, hi = P.min(0), P.max(0); esc = np.maximum(hi - lo, 1e-6) / 65535
        q = np.round((P - lo) / esc).astype(np.uint16); n8 = np.round(np.clip(N, -1, 1) * 127).astype(np.int8); m8 = np.repeat(pm, 3).astype(np.int8)
        reg = np.zeros(len(q), dtype=[('p', '<u2', 3), ('n', 'i1', 3), ('m', 'i1')]); reg['p'] = q; reg['n'] = n8; reg['m'] = m8
        uni, inv = np.unique(reg, return_inverse=True)
        # vértices na ordem em que os triângulos os usam: comprime melhor e desenha mais rápido
        prim = np.full(len(uni), -1); ordem = []; idx = np.empty(len(inv), np.uint32); inv = inv.ravel()
        for i, a in enumerate(inv):
            if prim[a] < 0:
                prim[a] = len(ordem); ordem.append(a)
            idx[i] = prim[a]
        uni = uni[ordem]; assert len(uni) < 65536, me.name
        blocos = [uni['p'].tobytes(), b'\0' * ((4 - len(uni) * 6 % 4) % 4), uni['n'].tobytes(), b'\0' * ((4 - len(uni) * 3 % 4) % 4), uni['m'].tobytes(), b'\0' * ((4 - len(uni) % 4) % 4), idx.astype('<u2').tobytes(), b'\0' * ((4 - len(idx) * 2 % 4) % 4)]
        b = b''.join(blocos); pos[chave] = len(geos); geos.append({'v': len(uni), 'i': len(idx), 'o': tam, 'lo': [round(float(a), 5) for a in lo], 'esc': [float(a) for a in esc]}); corpo.append(b); tam += len(b)
    cab = json.dumps({'geos': geos, 'ordem': ORDEM, 'pecas': [{'n': n, 'g': g, 'geo': pos[id(ge)], 'de': [round(c, 4) for c in de], 'giro': [round(c, 5) for e in gi for c in e]} for n, g, ge, de, gi in PECAS]}, separators=(',', ':')).encode(); cab += b' ' * ((4 - len(cab) % 4) % 4)
    Path(saida).write_bytes(struct.pack('<4sI', b'ORB1', len(cab)) + cab + b''.join(corpo))
    tv = sum(geos[p]['v'] for p in (pos[id(q[2])] for q in PECAS)); ti = sum(geos[p]['i'] for p in (pos[id(q[2])] for q in PECAS))
    print(f'{len(PECAS)} peças, {len(geos)} geometrias, {tv} vértices, {ti // 3} triângulos na cena, arquivo de {Path(saida).stat().st_size // 1024} KB')


assert {p[1] for p in PECAS} == set(ORDEM), {p[1] for p in PECAS} ^ set(ORDEM)
if AQUI and __name__ == '__main__':
    M = gravar(); exportar(M, AQUI / 'estacao-pecas.bin')
    if '--blend' in sys.argv:
        import bpy
        bpy.ops.wm.save_as_mainfile(filepath=str(AQUI / 'estacao.blend'), compress=True)
