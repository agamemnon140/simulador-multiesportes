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

- Fontes: a NBA recusa servidores de nuvem (sonda de 16/12/2026: CDN e PDF de lesões com 403,
  stats.nba.com sem resposta). A API pública da ESPN responde, com placares desde 2005, box
  score com +/- e lista de lesões. Fica a ESPN, não oficial, com a mesma regra das copas de
  futebol: fonte que muda de formato falha a ingestão.
- Nota por jogador estilo BPM: pesos das estatísticas por 48 minutos ajustados (ridge,
  ponderado por minutos) para prever o +/- em quadra, em 2016–2021
  (`eval/nba_coeficientes.mjs`). Dentro da temporada, a nota pesa a anterior como 1.200
  minutos; quem não tem histórico parte de −2,5.
- Força do time = média das notas ponderada pelos minutos projetados (média móvel no time; quem
  não entra em quadra vai sumindo), sem quem está "Out" nos jogos dos próximos 7 dias.
- Quem está na lista de lesões volta depois desses 7 dias, até nos playoffs, com os minutos de
  quando jogava (média só dos jogos em que entrou), salvo nota de fim de temporada. Antes de
  16/12/2026 o lesionado longo sumia da rotação e não voltava (OKC sem Holmgren e Jalen
  Williams ficava com 1% de título; o mercado dava ~8%). Os 240 minutos vão primeiro a quem
  joga mais, então a volta de um titular tira minutos do fim do banco.
- Diferença do jogo = 0,5 × Elo + 70 × força + mando de 60 (100 no 538). Calibrado em 2017–2021
  e conferido em 2022–2026 (6.605 jogos): perda logarítmica 0,6337 (Elo do 538 com mando 100),
  0,6230 (Elo com mando 60), 0,6138 (Elo + jogadores); acerto de 64,8%, 65,4% e 66,6%.
- Na simulação, cada time sorteia um desvio de força de 0,8 ponto que vale a temporada (estimado,
  não calibrado). Desempate simplificado: confronto direto, conferência, saldo, sorteio.
- No backtest, a força usa quem de fato jogou (aproxima saber o relatório de lesões antes).
- Estudo: plus/minus ajustado por quinteto (RAPM); calibrar o desvio de força da temporada.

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

## Xadrez

- Torneios de elite quando saem os emparelhamentos e o ranking mundial projetado, em clássico,
  rápido e blitz.
- Rating FIDE como força; modelo de empate por diferença de rating, cor e ritmo.
- Fontes: lista mensal da FIDE e transmissões do Lichess (API).
