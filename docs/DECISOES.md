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
- Fonte: API Jolpica (sucessora do Ergast); calendário e grid de 2027 do site oficial da F1
  (`data/f1/calendario_2027.csv`, `data/f1/grid_2027.csv`).
- Como ficou (16/12/2026): a Jolpica não traz clima nem safety car, então a perturbação é
  lida dos tempos (média de volta do vencedor contra a volta mais rápida; pole contra a típica
  da pista) e reduz o peso da sessão até 0,3. Desde 2024 a Jolpica só diz "Retired": esses
  abandonos contam meio para quebra, meio para batida. Os rótulos das pistas
  (`data/f1/pistas.csv`) são estimativas a revisar.
- Backtest de 16/12/2026 (`eval/f1_backtest.mjs`, 237 GPs de 2016–2026, previsão antes do fim
  de semana): perda logarítmica do vencedor 1,563 (base, uma nota só) → 1,547 (publicado);
  pole 1,582 → 1,532; Brier de zona de pontos 0,1663 → 0,1656. A pista ajuda muito na
  classificação e pouco na corrida, por isso vale metade na corrida.
- Safety car, safety car virtual e chuva exatos da OpenF1 (`data/f1/perturbacoes.csv`, 2023+)
  substituem a detecção pelos tempos onde existem. No backtest ficou empatado com a detecção
  (vencedor 1,548 contra 1,547, dentro do ruído). A bandeira vermelha da OpenF1 não é
  confiável (ela marca vermelha antes da largada em quase toda sessão) e quase não pesa.
- Corrida caótica por pista na simulação (chance histórica da pista; no caos, mais ruído e
  mais abandono) foi testada e não melhorou o backtest de forma clara: está no motor, desligada
  (`caosRuido = caosAbandono = 1`).
- Estudos: simulação volta a volta (PR próprio), dimensões de pista aprendidas, efeito de posição de largada.

## Copa do Mundo Feminina

- Só o torneio de 2027, a partir do sorteio, com o motor do futebol e força por seleção
  partindo do ranking da FIFA.

## Xadrez

- Torneios de elite quando saem os emparelhamentos e o ranking mundial projetado, em clássico,
  rápido e blitz.
- Rating FIDE como força; modelo de empate por diferença de rating, cor e ritmo.
- Fontes: lista mensal da FIDE e transmissões do Lichess (API).
