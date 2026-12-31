# Órbita

Uma cena 3D contínua, dirigida pelo scroll, com satélites reais em movimento. A pessoa informa a cidade e vê quando a Estação Espacial Internacional vai passar no céu dela.

No ar em https://orbita-nine-orcin.vercel.app

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # confere o cálculo das passagens com o Skyfield
npm run build    # gera a pasta dist/, um site estático
npm run dados    # atualiza a cópia das órbitas em public/data
```

O site não tem servidor nem chave de API: basta publicar `dist/` em qualquer hospedagem estática. Rode `npm run dados` antes de publicar.

## De onde vêm os dados

| Dado | Fonte |
| --- | --- |
| Órbitas | CelesTrak; se falhar, um espelho público no GitHub; se falhar, a cópia em `public/data` |
| Cidades | IBGE e GeoNames (`public/data/cidades.txt`); lugares menores pelo Open-Meteo |
| Nuvens | Open-Meteo (grátis para uso não comercial) |

As órbitas ficam guardadas no navegador por 6 horas, como o CelesTrak pede.

## Onde fica cada coisa

- `src/passagens.js`: cálculo das passagens (SGP4, altura do Sol, sombra da Terra)
- `src/dados.js`: fontes das órbitas
- `src/roteiro.js`: transforma a rolagem no progresso de cada capítulo e anima os textos
- `src/palco.js`: a câmera; cada capítulo é uma tomada em `tomada()`, e entre dois capítulos elas se misturam
- `src/globo.js`: Terra, atmosfera, estrelas e satélites
- `src/holograma.js`: a Estação sólida, o foguete, a vitrine e a montagem em 36 chegadas
- `src/esquema.js`: o desenho técnico (azul aceso, contornos, traços, chão quadriculado)
- `src/pecas.js`, `src/formato.js`: abrem `public/models/estacao.orb` e juntam as peças
- `src/fichas.js`, `src/detalhes.js`: ano, medida e texto de cada peça, e o que é apontado nela
- `blender/`: o modelo da Estação, peça por peça, em Python para o Blender
- `src/campo.js`: o campo de futebol em escala, com o jogo e a sombra da Estação
- `src/efeitos.js`: trajeto de 24 horas, auroras, estrelas cadentes e poeira
- `src/cenario.js`: Sol, janela da cúpula, esquema da sombra e nuvens
- `src/ceu.js`: trajeto desenhado sobre o horizonte
- `src/acabamento.js`: brilho, raios de Sol, refração e grão, somados à cena pronta
- `src/nevoa.js`, `src/ligacoes.js`, `src/letreiro.js`: desenham o que as camadas em C++ calculam
- `src/som.js`: som ambiente, gerado na hora
- `src/cidades.js`: busca de cidades
- `src/main.js`: liga tudo à página

## O modelo da Estação

Só é preciso refazer quando `blender/` mudar:

```sh
pip install bpy
python3 blender/estacao.py --blend   # grava as malhas e blender/estacao.blend
node scripts/luz-da-estacao.mjs      # calcula a luz em C++ e grava public/models/estacao.orb
```

## As camadas em C++

A pasta `cpp/` vira `public/motor.wasm` (WebAssembly com SIMD, 29 KB). `src/motor.js` faz a ponte; a página, o C++ e a placa de vídeo leem a mesma memória. Se o navegador não aceitar o módulo, `motor.pronto` fica falso e o site segue só com JavaScript.

| Arquivo | O que calcula |
| --- | --- |
| `orbitas.cpp` | SGP4 de órbita baixa, dois satélites por vez; os de órbita alta seguem no satellite.js |
| `rede.cpp` | vizinhos no espaço (linhas entre satélites) e o satélite sob o cursor |
| `fluido.cpp` | a névoa mexida pelo cursor, pelo Sol e pela rolagem |
| `poeira.cpp` | os grãos do letreiro final |
| `corpos.cpp` | a bola e os confetes |
| `tracos.cpp` | acha as quinas do modelo e emenda em traços, para o desenho se fazer ao longo da linha |
| `montagem.cpp` | o ritmo da montagem: a rolagem escolhe a peça, e ela entra, gira e encaixa no próprio tempo |
| `ferramentas/oclusao.cpp` | roda fora do navegador: mede a luz ambiente em cada vértice da Estação (`node scripts/luz-da-estacao.mjs`) |

O `.wasm` pronto fica no repositório, porque a hospedagem não tem compilador. Depois de mudar um `.cpp`:

```bash
pip install ziglang
sh cpp/compilar.sh
npm test         # compara o SGP4 em C++ com o satellite.js e testa as outras camadas
```

As linhas entre satélites ligam vizinhos por distância. São ilustração, não o mapa das conexões reais da rede.

## Desempenho

Há um laço só, no ritmo da tela da pessoa (60, 120, 144 Hz). Todo movimento é calculado por tempo, não por quadro. Se a média passar de 19 ms por quadro, `Palco.vigiar` baixa a resolução da cena até voltar a 60 quadros por segundo. Antes de borrar a imagem ele desliga o acabamento, e se nada disso ajudar, volta atrás. Celulares começam com mapas e malhas menores e sem acabamento. Abra com `?teste` para ter `window.orbita` no console. Quem pede menos movimento no sistema vê os mesmos textos, parados.

## Créditos

Mapas da Terra: Solar System Scope (CC BY 4.0). Cidades: IBGE e GeoNames (CC BY 4.0). O modelo da Estação foi feito no Blender e a ilustração do entardecer foi gerada no Higgsfield.
