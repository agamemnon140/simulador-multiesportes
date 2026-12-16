# Decisões

Tiradas numa sessão de perguntas em 16/12/2026. Documento de trabalho com o mesmo conteúdo:
[Simulador multiesportes: decisões](https://claude.ai/artifact/7RsWbhfgafiT9kf1kDQgiX).

## Comuns

1. Repo novo com a stack e o fluxo do `brasileirao-2027`; o Brasileirão continua separado.
2. Cada aba simula a temporada corrente do seu esporte, viva, com ingestão automática.
3. Família Elo com dados abertos. Camada extra só entra com dado gratuito e se o backtest
   mostrar ganho. Sem raspagem frágil nem dado pago.
4. Uma aba de ponta a ponta por vez: NFL, NBA, ATP, F1, Copa Feminina, futebol europeu,
   xadrez (ordem do calendário).
5. Interface em português, com termos consagrados (playoffs, seed, play-in, pole).
6. Só a temporada corrente, com evolução das chances; histórico de franquias fica para depois.

## NFL

- Elo do 538 (K 20, mando 48, regressão de 1/3, ×1,2 nos playoffs) com o ajuste de QB do
  QBElo de 2019. O valor de QB sai das estatísticas de jogo do nflverse (derivadas do
  play-by-play), corrigido pela defesa adversária.
- Backtest de 16/12/2026 (`eval/nfl_backtest.mjs`, 2005–2025, 5.698 jogos): perda logarítmica
  0,6295 (Elo puro), 0,6228 (Elo + QB), 0,6084 (Las Vegas). Ajustes medidos com 2005–2017 e
  conferidos em 2018–2025: média do QB com peso 0,2 por jogo (0,1 no 538) e QB sem histórico
  25 pontos abaixo da média da liga. Mando de 60 não melhora fora da amostra; fica 48.
- Descanso e viagem só entram se a porteira mostrar ganho (estudo).
- Tela: divisão, seed, playoffs, bye, Super Bowl e título; chance de cada jogo com a linha do
  Elo ao lado da de Las Vegas; tabela de QBs. "E se": fixar vencedores e trocar o QB titular.
- Desempates oficiais, com duas simplificações: os critérios de pontos viram o saldo em todos
  os jogos, e o último é sorteio.

## NBA

- Nota por jogador estilo BPM (box score), com a temporada anterior como ponto de partida.
- Força do time = soma das notas × minutos projetados (média recente, zerados para quem está
  "out" no relatório oficial de lesões), misturada ao Elo de time do 538 pré-2019 no peso do
  backtest. Correção manual só no "e se" (tirar jogador).
- Fontes: box score do CDN da NBA e relatório oficial de lesões. Confirmar primeiro numa
  Action que respondem (o stats.nba.com bloqueia nuvem).
- Estudo: plus/minus ajustado por quinteto (RAPM).

## Futebol europeu

- Champions, Europa League e Conference; Premier League, LaLiga, Serie A, Bundesliga,
  Ligue 1, Portugal, Holanda, Bélgica, Turquia, Escócia e Grécia; copas nacionais desses 11
  países jogo a jogo, resolvendo a cascata de vagas europeias de 2027-28.
- Motor do Brasileirão: força única por clube, todos os jogos alimentam a força, jogos
  europeus ligam as ligas. Clube de liga não simulada parte do coeficiente da UEFA.
- Fontes: football-data.co.uk (ligas) e JSON públicos da ESPN (copas), conferidos.
- Feito em 16/12/2026 (`engine/futebol/`). Como o football-data.co.uk não tem o calendário
  futuro, a ESPN (`scoreboard?dates=AAAAMM`, um pedido por competição e mês) é a fonte de todos
  os jogos e o id dela identifica os clubes; o football-data.co.uk confere cada placar das 11
  ligas (placar diferente trava a liga) e traz as odds para o backtest contra o mercado.
  Coeficiente de clubes da UEFA pela API pública da UEFA.
- Replay desde 2021-22 com 11 ligas, segundas divisões das cinco grandes, as três copas da UEFA
  com fases prévias e as copas nacionais que a ESPN tem (Bélgica, Turquia e Grécia ainda sem o
  endereço certo). Alfas "conservador" e mando do Brasileirão; degrau de partida por país e
  competição em 2021; clube de liga não simulada parte de ρ = −1,014 + 0,33 × ln(1 + pontos do
  coeficiente), reta ajustada nos 347 clubes das 11 ligas que têm coeficiente.
- Backtest (`eval/futebol_backtest.mjs`, ajuste 2022-23 e 2023-24, conferência desde 2024-25):
  nas ligas, perda logarítmica 0,983, igual ao motor sem ajuste; nas copas da UEFA 0,948 contra
  0,976; nas copas nacionais 0,943 contra 0,969. O mercado ainda é melhor nas ligas (0,966
  contra 0,984 em 4.883 jogos). A normalização pelo par, que a Copa Feminina usa, não melhorou
  aqui e ficou desligada.
- Tela: 11 ligas (título, topo, rebaixamento, chance de cada posição), Champions, Europa
  League e Conference (fase de liga de 36 e mata-mata com a árvore do regulamento), ranking
  europeu, "e se" de resultados de liga. Escócia com a divisão depois da 33ª rodada; Bélgica e
  Grécia só na fase de liga (os playoffs ainda não são simulados).
- Falta: copas nacionais jogo a jogo e a cascata de vagas europeias de 2027-28.
- Vaga extra na Champions (European Performance Spots): o coeficiente de cada país na temporada
  é somado dentro de cada simulação das três copas da UEFA (vitória 2, empate 1, prévias pela
  metade, bônus de participação, de colocação na fase de liga e de cada rodada do mata-mata,
  regras de 2024-25 a 2026-27), dividido pelos clubes do país. Refeito dos jogos, o de
  2025-26 dá Inglaterra 28,681 (UEFA: 28,680) e Espanha 21,969 (UEFA: 22,093).
- Mundial de Clubes 2029: ranking da FIFA refeito dos jogos da Champions de 2024-25 em diante
  (vitória 3, empate 1, 3 por fase alcançada, 12 para quem vai direto às oitavas), com o limite
  de dois por país. Mostrado como se fechasse no fim de 2026-27, guardando a vaga do campeão de
  2027-28. Arsenal soma 105 em 2024-25 e 2025-26 aqui; a FIFA mostrava 103 em abril de 2026.
- Seções padrão: classificação real, uma temporada sorteada (`rastro`) e evolução preenchida
  semana a semana desde agosto (`datasDeCorte`, `projetar({ ate })`). Na evolução do passado o
  calendário da fase de liga já é o sorteado, mesmo em datas anteriores ao sorteio.

## ATP

- Cada torneio quando a chave sai, e a temporada inteira: ranking de fim de ano e corrida ao
  ATP Finals.
- Etapa 1: Elo do 538 (K decrescente, geral + superfície, ajuste de melhor de 5 nos Slams).
  Etapa 2: modelo de pontos no saque.
- Agenda sorteada pelo ano anterior, trocada pela lista de inscritos. Visão de lesionados
  tirada dos resultados (abandonos, W.O., semanas sem jogar).
- Fontes: espelho arquivado da base do Sackmann (o repositório saiu do ar) para o histórico e
  o site da ATP para a temporada.

## F1

- Campeonatos de pilotos e construtores, chance por GP, "e se" de resultado de corrida.
- Carro (equipe) e piloto (contra o companheiro) separados; carro anda rápido, piloto devagar.
- Duas notas de ritmo em tempo: volta única (quali, % da pole) e corrida (diferença na
  chegada); a distância entre elas é aprendida por equipe. Corridas com chuva, safety car ou
  bandeira vermelha pesam menos; abandono vira chance à parte.
- Pista como 4 dimensões rotuladas (aceleração total, curvas lentas, curvas rápidas, rua).
- 2027 começa com o carro de 2026 puxado à média, piloto mantido.
- Fonte: API Jolpica (sucessora do Ergast).

## Copa do Mundo Feminina

- Só o torneio de 2027, a partir do sorteio, com o motor do futebol e força por seleção
  partindo do ranking da FIFA.
- Feito em 16/12/2026 (`engine/copa-feminina/`, sobre `engine/futebol/`). Fonte: base aberta de
  jogos de seleções femininas de Mart Jürisoo (`martj42/womens-international-results`, CC0),
  11.910 jogos desde 1956, atualizada a cada data FIFA.
- O ranking da FIFA feminino não sai em formato aberto e não responde da Action. Como ele é um
  Elo dos mesmos resultados, a força parte do zero em 1956 e é construída jogo a jogo, amistosos
  inclusive; faz o papel do ranking. **Para o Henrique confirmar.**
- Uma mudança no motor, medida: entre seleções a distância entre a melhor e a pior é muito
  maior que entre clubes, e com a média geral como referência as melhores ficavam presas no
  teto do núcleo (ataque 3, defesa 0,3). Cada jogo passa a ser normalizado pelo par (a média
  geométrica dos dois lados). Alfas "base" do motor (0,10 e 0,16), mando de 0,56 só para o
  Brasil, 2,4 gols num jogo equilibrado.
- Backtest (`eval/copa-feminina_backtest.mjs`, ajuste 2007–2017, conferência 2018–2026): nos
  torneios finais da conferência, perda logarítmica 0,791 contra 0,805 do motor do Brasileirão
  sem ajuste e 1,012 da climatologia; nas Copas de 2019 e 2023, 0,835 contra 0,869 e 0,983.
- Sorteio de 11/12/2026; as três vagas da repescagem intercontinental (fevereiro de 2027) são
  simuladas em jogo único, campo neutro, prorrogação e pênaltis. Grupos com o desempate da FIFA
  (sem fair play); oitavas 1A×2B, 1C×2D, 1B×2A, 1D×2C, 1E×2F, 1G×2H, 1F×2E, 1H×2G.

## Xadrez

- Torneios de elite quando saem os emparelhamentos e o ranking mundial projetado, em clássico,
  rápido e blitz.
- Rating FIDE como força; modelo de empate por diferença de rating, cor e ritmo.
- Fontes: lista mensal da FIDE e transmissões do Lichess (API).
