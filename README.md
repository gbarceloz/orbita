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
- `src/holograma.js`: a Estação sólida, em raio-x e desmontada
- `src/campo.js`: o campo de futebol em escala, com o jogo e a sombra da Estação
- `src/efeitos.js`: trajeto de 24 horas, auroras, estrelas cadentes e poeira
- `src/cenario.js`: Sol, janela da cúpula, esquema da sombra e nuvens
- `src/ceu.js`: trajeto desenhado sobre o horizonte
- `src/som.js`: som ambiente, gerado na hora
- `src/cidades.js`: busca de cidades
- `src/main.js`: liga tudo à página

## Desempenho

Há um laço só, no ritmo da tela da pessoa (60, 120, 144 Hz). Todo movimento é calculado por tempo, não por quadro. Se a média passar de 19 ms por quadro, `Palco.vigiar` baixa a resolução da cena até voltar a 60 quadros por segundo. Celulares começam com mapas e malhas menores. Quem pede menos movimento no sistema vê os mesmos textos, parados.

## Créditos

Mapas da Terra: Solar System Scope (CC BY 4.0). Cidades: IBGE e GeoNames (CC BY 4.0). O modelo da Estação foi feito no Blender e a ilustração do entardecer foi gerada no Higgsfield.
