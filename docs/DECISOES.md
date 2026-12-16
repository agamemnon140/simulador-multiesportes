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
