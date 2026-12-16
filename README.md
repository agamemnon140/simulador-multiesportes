# simulador-multiesportes

Simulador Monte Carlo de vários esportes, cada um numa aba com modelo próprio, inspirado nos
modelos antigos do FiveThirtyEight. O plano e as decisões estão em
[`docs/DECISOES.md`](docs/DECISOES.md); como cada aba se encaixa no repositório, em
[`docs/ESTRUTURA.md`](docs/ESTRUTURA.md).

App: https://agamemnon140.github.io/simulador-multiesportes/ (instalável no celular: no
iPhone, Compartilhar → Adicionar à Tela de Início; no Android, Instalar app).

## Estado (16/12/2026)

| Aba | Situação |
|---|---|
| NFL | Com números. Elo do 538 com ajuste de QB, 20.000 simulações da temporada com desempates oficiais e playoffs, "e se" de vencedores e de QB titular. Backtest 2005–2025 na porteira |
| NBA | Com números. Elo do 538 misturado a uma nota por jogador do box score, rotação projetada e lesões (ESPN), play-in e playoffs, "e se" de vencedores e de jogadores fora. Backtest 2022–2026 na porteira |
| ATP | Em construção |
| F1 | Em construção |
| Copa do Mundo Feminina | Em construção |
| Futebol europeu | Em construção |
| Xadrez | Em construção |

## Rodar

Node 22 ou mais novo. O motor, os backtests e a projeção não têm dependências; a interface usa
React e Vite.

```bash
npm ci
npm run dev                              # interface em http://localhost:5173
npm test                                 # motor e dados
npm run build                            # gera dist/ (a Action publica)
node scripts/nfl/ingerir.mjs             # resultados da NFL da temporada corrente (nflverse)
node scripts/nfl/ingerir.mjs --desde 1999  # refaz o histórico inteiro
node scripts/projetar.mjs                # mostra a projeção de cada esporte
node scripts/projetar.mjs --gravar       # grava projecao.json, previsoes.jsonl e evolucao.json
node eval/nfl_backtest.mjs --porteira    # backtest da NFL contra Elo puro e Las Vegas
node scripts/nba/ingerir.mjs             # NBA da temporada corrente (ESPN); --historico refaz desde 2005
node eval/nba_coeficientes.mjs           # pesos da nota de jogador da NBA (2016–2021)
node eval/nba_backtest.mjs --porteira    # backtest da NBA, 2022–2026
python3 scripts/icone/gerar.py           # refaz o logo e os ícones (precisa de Pillow)
```

## Como os números chegam à tela

```
fonte de cada esporte ──scripts/<id>/ingerir.mjs──▶ data/<id>/*.csv
                                                        │
                engine/<id>/: modelo ▶ replay dos jogos reais ▶ Monte Carlo
                                                        │
          scripts/projetar.mjs --gravar (Action "Publicar": a cada push e a cada 3 horas)
                                                        ▼
        data/<id>/projecao.json · previsoes.jsonl · evolucao.json ──▶ app/abas/<id>/
```

O app abre com a projeção publicada. O navegador só simula no "e se", com as mesmas funções
de `engine/`, num Web Worker.
