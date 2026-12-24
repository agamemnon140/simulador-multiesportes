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
| ATP | Com números. Elo do 538 por superfície (calibrado, com curva de idade) misturado ao modelo de pontos no saque, temporada 2027 inteira em 10.000 simulações: cada torneio, ranking de fim de ano, ATP Finals, chaves oficiais quando saem, lesões tiradas dos resultados e "e se" de tirar jogador. Backtest 2010–2026 na porteira |
| F1 | Com números. Carro e piloto separados, ritmo de quali e de corrida em tempo, pistas em 4 dimensões, abandonos à parte; 10.000 simulações de 2027 com cada corrida volta a volta (tráfego, pit stop, erros, quebra, safety car, bandeira vermelha, chuva), "e se" de resultado e de ritmo do carro. Backtests 2016–2026 e 2023–2026 (volta a volta) na porteira |
| F2 | Com números. Equipe e piloto separados (carro único), ritmo em tempo, sprint com grid invertido, estreantes com a nota da F3; 10.000 simulações de 2027 (classificação, sprint e longa com pole e volta mais rápida), fim de semana sorteado, "e se" de resultado e de ritmo da equipe. Backtest 2019–2026 na porteira |
| Copa do Mundo Feminina | Com números. Motor do futebol (força única de ataque e defesa) sobre todos os jogos de seleções desde 1956, 20.000 simulações da repescagem, dos grupos e do mata-mata, "e se" de resultados. Backtest 2007–2025 na porteira |
| Futebol europeu | Com números. Motor do Brasileirão sobre 39 mil jogos desde 2021-22 (11 ligas, segundas divisões, copas da UEFA e nacionais), 10.000 simulações das 11 ligas e da Champions, Europa League e Conference, ranking europeu, "e se" de resultados. Backtest contra o mercado na porteira. Falta: copas nacionais e cascata de vagas |
| Xadrez | Com números. Modelo de empate por rating, cor e ritmo ajustado em 37 mil partidas transmitidas pela Lichess, ranking mundial projetado nos três ritmos, corrida ao Candidates 2028 (chance de vaga por caminho e de vencer) e torneios de elite com "e se" quando saem os emparelhamentos. Backtest na porteira |
| AoE2 | Com números da ladder. Força das civs por tipo de mapa em 36 mil partidas 1v1 do topo da ladder, perfil de cada pro (mapas, civs preferidas), confronto com draft e placar parcial, e quem termina 2026 e 2027 em 1º da ladder. Torneios S-Tier e Elo de torneio esperam a coleta da Liquipedia (roda no computador, não na Action). Backtest na porteira |
| Oscar | Com números. Indicados e vencedores do Oscar e de sete prêmios antecedentes (Globo de Ouro, Critics Choice, SAG, DGA, PGA, WGA, BAFTA) desde 1990, mais grupos de críticos, festivais, Metacritic e bilheteria, na Wikipédia. Chance de indicação e de vitória nas 20 categorias de filme (principais e técnicas, com os sindicatos de cada área) e no Emmy (séries e atuações, com os prêmios de TV), refeita a cada prêmio que sai; tabela de quanto cada prêmio acerta o Oscar; "e se" de escolher vencedores dos prêmios que faltam. Backtest 2000–2025 na porteira |
| Bilheteria | Com números. Bilheteria mundial de cada filme de estúdio que vai estrear ou está em cartaz (orçamento, série, gênero, estúdio, época, visitas à Wikipédia, fama da obra de origem e palpites do The Direct pesados pelo histórico; em cartaz, a curva típica do que falta entrar), os maiores de cada ano e o draft do podcast The Town: placar de 2026 e montagem do de 2027. Backtest 2017–2026 na porteira |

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
node scripts/copa-feminina/ingerir.mjs   # jogos de seleções femininas (base de Mart Jürisoo)
node eval/copa-feminina_backtest.mjs --porteira  # backtest das seleções femininas
node scripts/futebol/ingerir.mjs         # futebol europeu da temporada corrente (ESPN, football-data.co.uk, UEFA)
node scripts/futebol/ingerir.mjs --desde 2021  # refaz o histórico do futebol
node eval/futebol_backtest.mjs --porteira  # backtest do futebol contra o motor sem ajuste e o mercado
node scripts/atp/ingerir.mjs             # partidas da ATP desde 2026, ranking e chaves (TennisMyLife, ESPN)
node scripts/atp/ingerir.mjs --historico # base da ATP de 1968 a 2025 em data/atp/cache/ (fora do git)
node scripts/atp/base.mjs                # refaz data/atp/elo_base.json a partir da base
node eval/atp_backtest.mjs --porteira    # backtest da ATP (precisa do --historico)
node eval/atp_idade.mjs                  # refaz a curva de idade da ATP
node eval/atp_pontos.mjs --porteira      # backtest do modelo de pontos no saque contra o Elo
node scripts/f1/ingerir.mjs              # F1: temporada corrente (Jolpica)
node scripts/f1/ingerir.mjs --desde 2014 # F1: refaz o histórico (~250 pedidos, uns 10 min)
node eval/f1_backtest.mjs --porteira     # backtest da F1 contra o modelo base
node scripts/f1/ingerir_openf1.mjs       # F1: safety car e chuva de cada sessão (OpenF1, 2023+)
node scripts/f1/ingerir_voltas.mjs --desde 2023 --pits-desde 2014  # F1: voltas e pit stops (horas: 500 pedidos/h)
node scripts/f1/pistas_voltas.mjs        # F1: mede e calibra cada pista para o volta a volta
node eval/f1_voltas_backtest.mjs --porteira  # F1: volta a volta contra a corrida de uma tacada
node scripts/f2/ingerir.mjs              # F2 e F3: resultados desde 2017/2019 e calendário (Open Sports Data)
node eval/f2_backtest.mjs --porteira     # backtest da F2 contra o modelo base
node scripts/xadrez/ingerir.mjs          # transmissões e ratings FIDE pela Lichess
node eval/xadrez_backtest.mjs --porteira # modelo de empate do xadrez contra Elo puro
node scripts/aoe2/ladder.mjs             # ladder 1v1 de AoE2 (aoe2companion)
node scripts/aoe2/liquipedia.mjs         # torneios de AoE2 (só fora da nuvem: a Liquipedia recusa a Action)
node eval/aoe2_ladder.mjs --porteira     # modelo de partida de AoE2 contra o rating puro
node scripts/oscar/ingerir.mjs           # Oscar, Emmy, prêmios antecedentes, sindicatos, críticos e festivais (~180 páginas da Wikipédia)
node scripts/oscar/filmes.mjs            # bilheteria e Metacritic de cada filme (API da Wikipédia)
node eval/oscar_backtest.mjs --porteira  # backtest do Oscar contra a pontuação de Nate Silver (--gravar atualiza a aba; --tecnicas, --emmy)
node scripts/bilheteria/ingerir.mjs      # bilheteria: filmes deste ano e do próximo (Wikipédia); --desde 2004 refaz a base; --reler AAAA-MM-DD relê os artigos desde a data
node scripts/bilheteria/visitas.mjs      # bilheteria: visitas aos artigos (Wikimedia); --tudo refaz desde 2015
node scripts/bilheteria/curva.mjs        # bilheteria: curva de cartaz, uma vez por ano (uns 30 min)
node eval/bilheteria_backtest.mjs --porteira  # backtest da bilheteria contra a conta simples (--gravar atualiza a aba)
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
