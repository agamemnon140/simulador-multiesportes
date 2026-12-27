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
- EPA testado e recusado (16/12/2026): rating de EPA de ataque por jogo (stats_team do nflverse,
  2004+), somado ou misturado ao Elo + QB. Melhor versão: −0,001 de perda logarítmica em
  2005–2017 e 2018–2025, +0,002 em 2026. Não paga a complexidade.
- Jogos futuros sem QB anunciado (todos depois do próximo, e os playoffs) usam o último titular
  conhecido do time. Até 16/12/2026 usavam a média de QB do time, o que ignorava reserva que
  assumiu (NE com DeVito no lugar de Maye ficava com 56% de playoffs; o mercado dava ~42%).
- Tela: divisão, seed, playoffs, bye, Super Bowl e título; chance de cada jogo com a linha do
  Elo ao lado da de Las Vegas; tabela de QBs. "E se": fixar vencedores e trocar o QB titular.
- Desempates oficiais, com duas simplificações: os critérios de pontos viram o saldo em todos
  os jogos, e o último é sorteio.

- Seed travado (27/12/2026, `eval/sem_objetivo.mjs`): quem não pode mais mudar de seed poupa
  titulares. Em 2002–2025 rendeu 9,3 ± 1,6 pontos abaixo do previsto com o QB de sempre (Las
  Vegas desconta 8,8) e 6,7 ± 1,6 já sabendo quem é o QB (Las Vegas: 6,1). O modelo tira 230 e 160
  de Elo. A regra (`engine/nfl/travado.mjs`) roda dentro de cada simulação, por contas dois a
  dois: acha 60 dos 76 casos do sorteio exaustivo e nenhum a mais. Reserva que joga só por isso
  não vira titular nos playoffs. Eliminado não é descontado: 28,4% previsto, 29,2% ocorrido.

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
- Tempo fora (16/12/2026): a data de volta sai da ESPN quando ela traz, senão do prazo escrito
  na nota ("10-to-14 days", "at least two weeks", "six months"; reavaliação e "pelo menos"
  ganham 25% de folga), com fim de temporada para "season-ending", ruptura de Aquiles ou LCA;
  "out for Wednesday's game" = 2 dias; sem prazo = 30 dias; nada escrito = 7 dias. Quem segue
  na lista depois do prazo perde ao menos o próximo jogo (`engine/nba/lesoes.mjs`).
- Quem está na lista de lesões volta depois do prazo, até nos playoffs, com os minutos de
  quando jogava (média só dos jogos em que entrou), salvo nota de fim de temporada. Antes de
  16/12/2026 o lesionado longo sumia da rotação e não voltava (OKC sem Holmgren e Jalen
  Williams ficava com 1% de título; o mercado dava ~8%). Os 240 minutos vão primeiro a quem
  joga mais, então a volta de um titular tira minutos do fim do banco.
- Ajuste por time (16/12/2026): um Elo extra que anda com o erro da previsão completa (K 5, metade
  passa de temporada), somado à diferença, e o peso do Elo cai para 0,3. Pega o que o box score
  não vê (o Denver de 2026-27 rendia 3,4 vitórias abaixo do previsto). Escolhido em 2022–2024
  (log 0,6210 → 0,6169) e conferido em 2025–2026 (0,6030 → 0,5952) e 2026-27 até 15/12 (0,6222 →
  0,6173). Em 2017–2021 piora, mas ali as notas de jogador estão dentro da amostra dos pesos.
- Diferença do jogo = 0,5 × Elo + 70 × força + mando de 60 (100 no 538) antes do ajuste por time. Calibrado em 2017–2021
  e conferido em 2022–2026 (6.605 jogos): perda logarítmica 0,6337 (Elo do 538 com mando 100),
  0,6230 (Elo com mando 60), 0,6138 (Elo + jogadores); acerto de 64,8%, 65,4% e 66,6%.
- Na simulação, cada time sorteia um desvio de força de 0,8 ponto que vale a temporada (estimado,
  não calibrado). Desempate simplificado: confronto direto, conferência, saldo, sorteio.
- No backtest, a força usa quem de fato jogou (aproxima saber o relatório de lesões antes).
- Playoffs (16/12/2026): a rotação encurta. Nos box scores de 2016–2026, quem joga 28+ minutos
  ganha de 1 a 3 minutos nos playoffs e o banco perde de 3 a 4 (`minutosDePlayoff`). Usar isso nos
  jogos de playoff melhora o backtest deles (log 0,6122 → 0,6106 em 2017–21; 0,6420 → 0,6408 em
  2022–26). Os playoffs têm 7 pontos a menos por jogo e mando ganhando 60% (57% na temporada),
  mas mando maior ou diferença multiplicada nos playoffs não melhoram fora da amostra.
- Reposição por posição (16/12/2026): os minutos de quem está fora vão primeiro para quem joga
  na mesma posição (G, F, C da ESPN). Log 0,6133 → 0,6127 (2017–21) e 0,6082 → 0,6078 (2022–26).
- RAPM por formação testado (16/12/2026), fica como estudo, desligado: trechos de formação das
  jogadas da ESPN desde 2016 (`engine/nba/trechos.mjs`, `data/nba/trechos/`, 5 MB), ridge com a
  nota do box score como prior, refeito a cada 14 dias no replay. Com lambda baixo exagera
  (log 0,75); com lambda 100–150 empata com o box score (0,6084–0,6087 contra 0,6082 em
  2022–2026) e piora a temporada atual (0,621–0,624 contra 0,617). O ajuste por time já capta
  boa parte do que a formação traria. Ligar com `replay(..., { rapm: { trechos, lambda } })`.
- Posição travada (27/12/2026, `eval/sem_objetivo.mjs`): quem não pode mais mudar de posição (1º
  a 10º) perde 140 de Elo na simulação e 120 no replay, onde já se sabe quem jogou. Medido em
  2017–2026: −147 ± 32 e −120 ± 32. Ajustado até 2021, reduz a perda nos 88 jogos afetados de
  2022 em diante em 0,072 ± 0,037. Eliminado não é descontado: cai 3 pontos, mas quem está por
  um fio cai o mesmo, então a causa não é a falta de objetivo.
- Estudo: calibrar o desvio de força da temporada.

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
- Clube sem objetivo na Champions (27/12/2026): 25 jogos de eliminados e 25 de classificados com a
  faixa definida nas duas últimas rodadas de 2021 a 2025, pouco para concluir; sem desconto. Nas
  ligas, o campeão já definido rende 0,5 gol a menos (estudo, fora do modelo).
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
- Etapa 1: Elo do 538 (K = 250/(partidas+5)^0,4, nota geral + nota por superfície com peso
  1/2, K ×1,1 nos Slams, conversão de melhor de 3 para melhor de 5 pela chance por set).
  Etapa 2: modelo de pontos no saque.
- Calibração: o Elo puro é confiante demais (favorito de 85% vencia 77%). A diferença de notas
  é multiplicada por 0,8 na previsão; medido em 2010–2017 e conferido em 2018–2026.
- Idade (pedido do Henrique em 16/12): na virada do ano a nota anda o que a idade costuma
  render, pela curva medida em 1990–2016 (`eval/atp_idade.mjs`: +83 aos 18, ~0 aos 24–25,
  −15 a −25 dos 27 aos 32), aplicada com 75% (fração escolhida em 2010–2017).
- Backtest de 16/12/2026 (`eval/atp_backtest.mjs`, 47.899 partidas do circuito 2010–2026):
  perda logarítmica 0,6009 (publicado), 0,6046 (sem idade), 0,6068 (só nota geral), 0,6086
  (538 sem calibração); acerto 67,0%, contra 65,5% de seguir o ranking. Fora da amostra
  (2018+), a idade leva de 0,6260 a 0,6210. Nos Slams o ajuste de melhor de 5 melhora.
- Temporada: calendário do ano anterior 52 semanas depois. Cada jogador do ranking da ESPN
  escolhe os torneios pela própria agenda do ano anterior (Slams 97%, Masters ~93% para o
  top 70), um por semana; desiste com 4% + 3% por abandono ou W.O. nos últimos 12 meses.
  Quem não joga há mais de 10 semanas ao fim do circuito fica "afastado": metade da chance de
  jogar até fevereiro. As vagas que sobram (20% da chave) vão para um entrante genérico (média
  dos 100–150 do ranking, menos 40). Sorteio com cabeças de chave e byes da ATP, pontos da
  tabela de 2024, ATP Finals com os 8 primeiros. A forma de cada jogador varia ±60 pontos de
  Elo entre simulações.
- Etapa 2 (16/12): modelo de pontos no saque. Notas de saque e devolução por jogador (excesso
  sobre a média da superfície, passo decrescente com a experiência, peso pelos pontos jogados),
  cadeia de Markov ponto → game → set → partida (tie-break de 10 no set decisivo dos Slams),
  excessos × 0,75 na previsão. Sozinho prevê pior que o Elo (0,5896 contra 0,5801 em
  2010–2017); misturado em log-odds com peso 0,3 (escolhido em 2010–2017) melhora fora da
  amostra: 0,6237 → 0,6175 de 2018 em diante, 0,5623 → 0,5503 nos Slams. Porteira em
  `eval/atp_pontos.mjs`. A simulação usa a mistura (tabela pré-calculada da cadeia de Markov).
- Confronto (16/12): dois jogadores quaisquer, superfície e melhor de 3 ou 5, opcionalmente a
  partir de um placar parcial (sets, games, pontos, quem saca, tie-break). As chances por ponto
  são deslocadas para a partida dar a chance publicada (mistura), e daí saem placar em sets,
  chance de manter o saque, de ganhar o set e o game atual, games e tie-breaks esperados. Cada
  jogo de chave publicada abre o confronto. Placar ao vivo ainda não (falta fonte ponto a ponto).
- Seções (padrão comum): Chances, Classificação (ranking ATP de 52 semanas + corrida da
  temporada, selo nos 8 do Finals), Torneios (no lugar de Jogos: calendário, chaves e "e se" de
  escolher o campeão), Uma temporada (campeão de cada torneio, ATP Finals e ranking final de uma
  temporada sorteada), Elo, Lesões, Evolução (Finals, nº 1, Slams), Modelo. "E se" também tira
  jogador do ano. Evolução começa em 16/12/2026: a temporada 2027 ainda não tem passado.
- Fontes: TennisMyLife (base no formato do Sackmann, com ids da ATP, atualizada na temporada;
  o espelho no GitHub parou em jan/2026 e só serve para anos fechados) e ESPN (ranking e
  chaves). A base bruta é de uso não comercial e não é redistribuída: o histórico fica em
  cache fora do git e o repositório guarda só o Elo ao fim de 2025 e as partidas desde 2026.
  O site da ATP recusa a nuvem (403).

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
- Corrida volta a volta (16/12, pedido do Henrique): ritmo do carro (nota de corrida × tempo de
  volta) mais forma do fim de semana, desgaste do pneu, ruído de volta; tráfego (quem alcança só
  passa com ritmo de sobra para a pista); pit stops com a perda medida em cada pista e parada
  lenta por equipe; erros que custam segundos e às vezes viram batida, safety car ou bandeira
  vermelha (chuva e rua aumentam); quebra volta a volta; safety car junta o pelotão e barateia o
  pit. Parâmetros de cada pista medidos nas voltas e pit stops da Jolpica (2023–2026) e
  calibrados com os grids reais até a simulação bater com o observado (`data/f1/pistas_voltas.csv`;
  safety car 51% contra 47%, abandonos 2,4 contra 2,4 por corrida). Backtest 2023–2026 (93 GPs):
  vencedor 1,564 contra 1,598 da corrida de uma tacada; pódio 0,0830 contra 0,0835. Atenção:
  os parâmetros das pistas saem desses mesmos anos.
- Estratégia de pit (16/12, pedido do Henrique): cada carro sorteia 1, 2 ou 3 paradas no costume
  da pista, medido nas corridas limpas desde 2023 (sem safety car, VSC, vermelha nem chuva;
  paradas na volta 1–2 ou com mais de 60 s são reparo), com a fração da prova de cada parada e
  espalhamento de 4 voltas (desvio robusto medido 3, desvio padrão 5,6), encolhido para a média
  da F1 com 15 pilotos fictícios. Sob safety car quem está a até 30% do stint da parada antecipa
  (custa metade) e refaz o plano; quem não tem parada pela frente troca pneu de graça em metade
  das vezes; a bandeira vermelha vale como a próxima parada. No backtest fica dentro do ruído
  (vencedor 1,559–1,581 conforme variações, contra 1,598 da corrida de uma tacada): é realismo da
  corrida mostrada, não ganho de previsão.
- Pneus (16/12, pedido do Henrique): composto de cada stint da OpenF1 (`data/f1/stints.csv`,
  2023+). Em cada corrida seca, regressão do tempo de volta limpa em piloto + volta (combustível)
  + composto + composto × idade; por pista, a mediana das corridas puxada para a da F1 com 2
  corridas fictícias e posta na ordem física (macio mais rápido novo e com mais desgaste; com
  poucas corridas a medição às vezes inverte). Achado: no ritmo de corrida o macio quase não é
  mais rápido que o médio (mediana da F1 ≈ 0), e o duro fica ~0,1 s atrás; a diferença está no
  desgaste. As estratégias passam a ser sequências de compostos (p. ex. médio → duro) com a
  chance e as voltas de parada vistas nas corridas limpas da pista, encolhidas para a F1 com 15
  pilotos fictícios; a regra de dois compostos no seco vem junto, porque os dados a seguem. Na
  chuva, um pneu genérico.
- Safety car e VSC (16/12, pedido do Henrique): o safety car compacta o pelotão na 1ª volta
  (sobra 35% da diferença acima de 0,8 s) e forma a fila na 2ª; o VSC não compacta (todos andam
  no delta, 1,35× a volta) e o pit custa 60%. Só antecipa a parada sob SC/VSC quem tem pneu com
  meio stint ou mais. O que uma batida chama: vermelha 5%, SC 30%, VSC 12%; carro quebrado na
  pista: SC 6%, VSC 15%; o resto vem de SC e VSC "sem batida" calibrados por pista até bater
  com a OpenF1 (VSC 28% das corridas simuladas contra 29% observado).
- Classificação em três etapas (16/12, pedido do Henrique): Q1, Q2 e Q3 (e SQ1–SQ3 na sprint),
  cada uma uma volta nova com 75% da variância comum ao dia; Q1 e Q2 cortam (n − 10)/2 carros.
- Backtest 2023–2026 (n = 1000) com pneus, VSC e compactação: vencedor 1,572 contra 1,596 da
  corrida de uma tacada; as mudanças ficam dentro do ruído (1,57–1,58). É realismo da corrida
  mostrada, não ganho de previsão.
- A seção Corridas sorteia um fim de semana: Q1–Q3 e a corrida volta a volta (e a sprint), com
  posição por volta, diferença para o líder, pneu, paradas feitas/planejadas e os lances (`corridaVoltaAVolta` em `engine/f1/temporada.mjs`).
- Incerteza dos carros na temporada (16/12, pergunta do Henrique): o backtest por GP não testa
  o sorteio pré-temporada nem a deriva. `eval/f1_temporada_backtest.mjs` prevê o campeonato em 3
  momentos de cada ano de 2016 a 2026 (antes do 1º GP, a 1/3 e a 2/3) e compara com o final.
  Com a incerteza (sigma0 0,2%, deriva 0,035% por GP): campeão de construtores 0,415 contra
  0,537 sem ela, RPS das equipes 0,0586 contra 0,0651; campeão de pilotos empata (0,75). Variar
  sigma0, sigma0Regra e a deriva troca um pouco de uma medida por outra, sem ganho claro: ficam.
  Porteira no CI.
- Convergência dos carros: na quali, a diferença de cada equipe para a média encolhe do 1º ao
  último terço do ano (inclinação 0,90 corrigida pela confiabilidade, ≈ 0,75% da distância por
  GP; desvio do pelotão 0,89 → 0,84% da volta); de um ano para o outro a inclinação é 0,88 (0,92
  do 1º para o 2º ano de regra). Ligada no simulador (`convergencia` 0,0075) o backtest de
  temporada empata (0,751 contra 0,756 no campeão de pilotos, RPS igual). O Henrique pediu para
  ligar mesmo com o empate (17/12): `convergencia` 0,0075, por ser um efeito medido no dado.
- Estudos: nota de chuva por piloto, dimensões de pista aprendidas, estratégia ótima por equipe.

## F2

Pedido do Henrique (16/12/2026): separar o bloco de F1 em F1 e F2 e simular também a F2.

- Fonte: [Open Sports Data](https://github.com/open-sports-data/formula2) (CC0, compilado da Wikipédia), com
  classificação, sprint e corrida longa de 2017 a 2026, tempos inclusive, e o calendário de 2027. Jolpica e
  OpenF1 só têm F1. A F3 do mesmo projeto dá a nota de quem estreia. Rodada sem tempos (Abu Dhabi 2026) usa a
  diferença mediana de cada posição; corrida cancelada (Melbourne 2025) só conta os pontos.
- Motor próprio em `engine/f2/`, com o desenho da F1 (equipe + piloto, em tempo, volta única e corrida) e sem
  importar `engine/f1/`, para as duas abas evoluírem sem conflito. Sem pistas em dimensões: com carro único, o
  efeito de pista por equipe seria ruído.
- Sprint com os 10 primeiros da classificação invertidos: a posição de largada entra na conta do ritmo e na
  chegada simulada. Pontos de 2027: longa 25–1, sprint 10–1 (8 primeiros), pole 2, volta mais rápida 1.
- Entre temporadas: equipe volta 30% para a média, piloto 40%. Estreante herda 75% da nota da F3.
- Título antes da temporada: com as notas sozinhas o modelo dava 96% a Dürksen em 2026 e quase zero a campeões
  como Drugovich e Schumacher. A forma de cada piloto passeia ao longo do ano (0,16% por rodada), calibrada na
  chance que o modelo deu ao campeão de 2019 a 2026 (perda 3,02, contra 3,09 de sortear).
- Grid 2027 em `data/f2/grid_2027.csv`, à mão; a segunda vaga da LN4 Fusion entra como "A definir".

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
- Implementado em 16/12/2026. A lista oficial (ratings.fide.com) não responde dos servidores do
  GitHub; os ratings vêm do espelho da lista FIDE que a Lichess mantém (`/api/fide/player/{id}`).
  Partidas da base mensal de transmissões da Lichess desde 2023 (só cabeçalhos; ritmo pela regra
  da FIDE a partir do controle de tempo).
- Modelo: logit ordenado em pontos de rating, P(brancas) = σ(a(dif + b) − c),
  P(pretas) = σ(−a(dif + b) − c), limiar c = c0 + c1 · (média − 2600)/100, ajustado por máxima
  verossimilhança por ritmo em partidas de média 2500+. Backtest de 16/12/2026
  (`eval/xadrez_backtest.mjs`, ajuste até nov/2025, teste dez/2025–nov/2026), perda logarítmica
  de três resultados: clássico 0,933 contra 1,137 do Elo puro com taxa média de empates; rápido
  1,035 contra 1,140; blitz 1,035 contra 1,069. Vantagem das brancas de 48 (clássico), 56
  (rápido) e 26 (blitz) pontos. O nível médio quase não mexe no empate do clássico entre 2500+
  (c1 ≈ 0); no rápido e no blitz a elite empata mais.
- Torneios: transmissões oficiais da Lichess (tier alto) com média do topo 2650+, em todos contra
  todos, suíço (emparelhamento holandês simplificado a cada simulação) e match. Empate no 1º lugar
  vai a playoff (rápidas, blitz, Armagedom). Mata-mata e por equipes ficam de fora.
- Ranking: top 100 ativo de cada ritmo; agenda = partidas transmitidas nos últimos 12 meses,
  trocadas pelas partidas emparelhadas dos torneios acompanhados; rating anda pela regra da FIDE
  (K 10 no clássico, 20 no rápido e blitz). Força verdadeira = rating + desvio de 23 (clássico),
  27 (rápido) e 43 (blitz) pontos, medido como o excesso da variação de 12 meses do topo sobre a
  sorte das partidas. Nas últimas semanas do ano a projeção já é da temporada seguinte.
- Corrida ao Candidates 2028 (pedido do Henrique, 16/12/2026): regulamento da FIDE de julho de
  2026, oito vagas, duas por caminho (Grand Swiss, Total Chess Tour, Copa do Mundo, Circuit), sem
  vaga por rating. Mostra a chance total de vaga, a de cada caminho e a de vencer o Candidates.
  Sindarov, campeão desde 11/12/2026, fica fora; Carlsen joga o Total Chess mas não fica com vaga.
  Simplificações: campos da Copa (128) e do Grand Swiss (100) pelos maiores ratings; Total Chess
  com os 24 de maior rating médio nos três ritmos; Circuit = pontuação atual (Wikipedia, que
  reproduz a FIDE) + média por evento mantida até 12 eventos, com sorte; vagas resolvidas na
  ordem do regulamento.
- Quem joga pouco (pedido do Henrique, 16/12/2026): (1) a incerteza da força de cada jogador
  escala com √((1 + mediana/partidas)/2), entre 0,8× e 1,8× o desvio do ritmo (premissa: o
  histórico não consegue medir isso, porque o rating de quem joga pouco quase não se mexe);
  (2) chance de parar de jogar medida no histórico das transmissões (top 150, ano seguinte sem
  partida): no clássico 30% com até 5 partidas no ano, 23% com 6–15, 8% com 16–30, 4% acima;
  quem termina a temporada sem partida sai do ranking; (3) na corrida ao Candidates, só entra na
  Copa e no Grand Swiss quem jogou 10 clássicas transmitidas no último ano (Total Chess: 10 nos
  três ritmos), quem para fica fora de tudo, e pelo Circuit só se classifica quem chega a 8
  eventos no ciclo (regulamento). A seção Chances abre com o resumo da corrida ao Candidates.

## Age of Empires II

Decididas numa sessão de perguntas em 16/12/2026.

- O que simula: cada torneio S-Tier quando a chave ou os grupos saem, e a temporada inteira
  (ranking de força projetado para o ano). 1v1 e também torneios por equipes.
- Força: Elo de partidas de torneio, contado jogo a jogo dentro de cada série melhor de N,
  misturado ao rating da ladder 1v1 (termômetro de forma) com o peso que o backtest escolher.
  As contas da ladder ligam-se aos jogadores pelos ids que a Liquipedia lista.
- Mapa como dimensões por jogador (aberto, fechado, água, híbrido), como as pistas da F1, só
  onde o torneio anuncia o pool.
- Draft de civilizações: quando o draft de um jogo é conhecido, a chance usa a força da civ
  naquele tipo de mapa (ladder de alto nível, por patch, puxada para o patch anterior enquanto o
  atual tem poucos jogos) e a afinidade do jogador com a civ (histórico em torneio, encolhido
  para a média). Antes do draft, a média das civs que cada um costuma pegar no mapa. "E se" de
  escolher as civs.
- Times: força de cada partida = média dos Elos de times de quem joga (Elo de times separado do
  1v1), mais um ajuste de entrosamento só se o backtest aprovar.
- Ranking do ano (AoE2 não tem ranking oficial com pontos): chance de terminar o ano como nº 1
  do nosso Elo, títulos S-Tier esperados, prêmio esperado e chance de terminar em 1º da ladder
  1v1 Random Map (foto de 31/12, conta principal, partidas no ritmo recente com resultado pela
  força verdadeira). Torneios A-Tier alimentam o Elo, mas não aparecem na tela.
- Séries jogo a jogo com a regra do torneio quando a Liquipedia traz (quem escolhe o mapa, civ
  sem repetir); sem regra, mapa do pool.
- Torneios futuros sem chave: calendário da Liquipedia, convidados pelos critérios do torneio e
  vagas de qualificatória sorteadas entre os jogadores do Elo.
- Seções: **Torneios primeiro**, com uma subseção por torneio (chave, grupos, chances, "e se");
  depois as padrão (Chances, Classificação com nosso Elo e a ladder lado a lado, Jogos, Uma
  temporada, Evolução, Modelo) e Confronto (dois jogadores, mapa, civs, melhor de N e placar
  parcial da série).
- Histórico: Elo desde 2015 como aquecimento, ajuste em 2020–2023 (DE), conferência em
  2024–2026 por jogo e por série, comparado ao aoe-elo e a seguir a ladder.
- Evolução: o ranking do ano começa em 2027; cada torneio tem a sua, jogo a jogo, e os S-Tier
  de 2026 já disputados são preenchidos de trás para a frente.
- Fontes: Liquipedia (CC-BY-SA, chaves e resultados jogo a jogo com mapa e civ), ladder
  (aoe2companion ou API da Relic), estatísticas de civ do aoestats. Coleta na Action; o
  User-Agent leva só o nome do simulador, sem contato pessoal.

Como ficou (16/12/2026):

- A Liquipedia recusou a Action no primeiro pedido (página de "Rate Limited"; os termos pedem
  contato no User-Agent, que o Henrique preferiu não dar). Decisão: a coleta da Liquipedia roda
  no computador dele (`node scripts/aoe2/liquipedia.mjs`, um pedido a cada 2,6 s, só baixa o que
  mudou) e o texto cru vai para `data/aoe2/liquipedia/paginas.json`. Até lá, Torneios, Jogos e o
  Elo de torneio ficam vazios na tela; o motor (`engine/aoe2/montar.mjs`, `torneio.mjs`,
  `elo.mjs`) e a leitura do wikitexto estão prontos e testados em amostras, a conferir com as
  páginas reais.
- O aoe2companion responde da Action e liga cada conta ao jogador da Liquipedia e às contas
  secundárias. A ladder do DE não tem temporada (rating contínuo). A coleta guarda o top 1.000,
  o histórico semanal de rating e as partidas 1v1 RM das 200 contas do topo (12 páginas de 20 por
  conta na primeira coleta; depois só as novas). O aoestats não tem API (só HTML), por isso a
  força das civs é medida nas nossas partidas.
- Backtest de 16/12/2026 (`eval/aoe2_ladder.mjs`, 36.445 partidas de nov/2025 a dez/2026, ajuste
  nas 70% mais antigas, conferência nas 10.934 mais novas): perda logarítmica 0,5247 só com o
  rating, 0,5234 com as civs por tipo de mapa, 0,5235 com a afinidade jogador × civ (não ajuda na
  ladder) e 0,5219 com o desvio de cada jogador por tipo de mapa; acerto 73,7% → 73,9%. As civs
  e os mapas ajudam pouco mas de forma consistente; a afinidade fica, encolhida, porque é o que
  o draft de torneio precisa, e volta a ser medida com os jogos de torneio.
- Projeção da ladder: força = média dos ratings das últimas 12 semanas com jogo; passo semanal
  da força de 10 pontos (medido no histórico: desvio de ~60 na mudança de 26 semanas das contas
  acima de 2500, com viés de sobrevivência); adversário em média 232 pontos abaixo (diferença
  média nas partidas do topo); K 32. Em dezembro mostra também a foto de 31/12 do ano que
  termina. Evolução preenchida semana a semana desde janeiro de 2026 com as contas que estão no
  topo hoje.
- Rótulos dos mapas por tipo (`data/aoe2/mapas.csv`) são estimativas a revisar, como as pistas
  da F1.
- Calendário S-Tier de 2027 (lista do Henrique, 16/12/2026, tirada da Liquipedia):
  `data/aoe2/calendario.csv` com T90 Titans League 6: Platinum League (1/2 a 28/3, US$ 100 mil,
  24 jogadores), Royal Blood (15 a 18/4, Sucha, US$ 50 mil) e um evento da MembTV (26/4 a 6/6,
  a anunciar). Enquanto não há chave, a temporada S-Tier é simulada com campo estimado (3/4 das
  vagas aos mais fortes com a forma variando, o resto de qualificatória, 16 quando o número não
  saiu), chave simples melhor de 5 e final melhor de 7, e a divisão típica do prêmio. A força é
  a da ladder até chegar o Elo de torneio.

## Oscar

Pedido do Henrique (20/12/2026): tratar o Oscar como esporte, ver as correlações com os prêmios antecedentes e
criar uma previsão.

- Fonte única: as páginas de cada categoria na Wikipédia em inglês (Oscar, Globo de Ouro, Critics Choice,
  SAG/Actor Awards, DGA, PGA, WGA e BAFTA; 43 páginas, lista em `scripts/oscar/paginas.mjs`), lidas pelo
  wikitexto cru. Cada uma tem a tabela de todos os anos, já com os indicados da temporada corrente. Vencedor é a
  linha em amarelo (#FAEB86), azul-claro (#B0C4DE) ou negrito. Página que mudar de formato derruba a ingestão.
- Categorias: as 8 principais (filme, direção, 4 de atuação, 2 de roteiro). Quem concorre é a pessoa nas
  atuações e o filme nas outras; o nome vira chave sem acento, pontuação, artigo e subtítulo.
- Modelo inspirado no de Nate Silver no FiveThirtyEight (2009–2013), mas com o peso de cada prêmio tirado de
  regressão: logística para a indicação (antes da lista do Oscar) e logit condicional para a vitória, as duas
  com ridge (λ = 1, escolhido no backtest). Treino nos filmes de 2000 em diante.
- O modelo de cada momento usa só os eventos já acontecidos (indicações e vencedores de cada prêmio), e é
  reajustado nos anos de treino com esses mesmos eventos. O momento da temporada sai dos próprios dados; o
  calendário (`data/oscar/calendario.csv`, à mão) só dá as datas.
- Extras que o backtest aprovou: o "tamanho" do filme (indicações somadas em todas as categorias dos prêmios já
  anunciados) antes da lista do Oscar e, depois dela, as outras indicações do filme no Oscar. O Globo tem um só
  roteiro: um filme que outro prêmio pôs em roteiro original sai do grupo de adaptado, e vice-versa.
- Surpresas: a parte das vagas que vai para quem não tinha indicação nenhuma é sorteada pela distribuição
  histórica.
- "E se": escolher o vencedor de um prêmio que ainda não saiu; o motor reajusta no aparelho.
- Backtest deixa-um-ano-fora, 2000–2025 (26 anos × 8 categorias). Porteira: depois da lista do Oscar, não pode
  perder da pontuação de Silver; antes, não pode perder da chance igual entre os candidatos.
- Pedido seguinte do Henrique (20/12): críticos regionais, festivais, bilheteria e nota da crítica. Entraram os
  quatro grupos de críticos nacionais (NYFCC, LAFCA, NBR, NSFC; só o vencedor, como contagem), Palma/Leão/Urso
  e prêmios de atuação de Cannes e Veneza, o prêmio do público de Toronto (vencedor 1, 2º e 3º 0,5), e do
  artigo de cada filme a nota no Metacritic e a bilheteria mundial (`scripts/oscar/filmes.mjs`; o Rotten
  Tomatoes vem pouco preenchido e não entrou). No backtest ajudam muito em dezembro (perda 1,73 → 1,58, favorito
  32% → 45%) e pioram de janeiro em diante, então saem quando chegam os vencedores do Globo/Critics Choice ou as
  indicações dos sindicatos (`eventosDoModelo`); Toronto fica sempre (ajuda em todos os momentos). A
  bilheteria é a de hoje: nos anos antigos inclui o que veio depois do Oscar, e parte do ganho pode ser isso.
- Pedido de 23/12: categorias "below the line" e prêmios de TV.
  - As outras 12 categorias do Oscar (fotografia, montagem, direção de arte, figurino, maquiagem, som, efeitos,
    trilha, canção, animação, internacional, documentário), todas pela chave do filme, com o sindicato da área
    (ASC, ACE, ADG, CDG, MUAHS, CAS, MPSE, VES, Annie; PGA/DGA no documentário e PGA na animação) e as categorias
    iguais de BAFTA, Critics Choice e Globo. Críticos e festivais não entram; depois da lista, conta quantas
    outras indicações técnicas o filme tem. Som antes de 2020 = mixagem. Vagas = número de indicados do ano.
    Backtest próprio (`--tecnicas`, λ 1): véspera 0,867 contra 1,065 do Silver; dezembro só empata com a chance
    igual (1,80 × 1,84).
  - Emmy (9 categorias: séries de drama, comédia e minissérie e as atuações principais) com Globo, Critics
    Choice, SAG, PGA e WGA de TV e o Emmy do ano anterior. Tudo fica no ano da temporada de prêmios (Emmy de
    set/Y+1 = ano Y, com o Globo de jan/Y+1). O sinal é fraco: o Globo de janeiro premia o ano anterior, e muita
    série do Emmy estreia de janeiro a maio. Backtest `--emmy` com λ 3 (melhor que 1): lista 1,59 contra 1,64 do
    Silver; antes da lista, favorito acerta 1 em 4. DGA de TV ficou de fora (tabela com rowspan na série).
  - Leitura da Wikipédia: só a tabela principal de cada ano (`soTabelaPrincipal`), sem as listas de
    pré-selecionados; filme em itálico com nome de ano ("1917", "2046") não é mais a célula do ano (o erro
    apagava a temporada 2019 em Melhor filme, roteiro original, WGA e Critics Choice).
  - O momento de cada prêmio é o das categorias principais de cinema: PGA de documentário e WGA de TV, que
    saem antes, esperam.


## Impacto de cada resultado nas fichas de jogo (12/2026)

- Cada ficha de jogo da NFL, NBA, futebol europeu (ligas e fase de liga das copas da UEFA) e Copa Feminina mostra a
  chance dos times mais afetados hoje e em cada resultado, como o "o que este jogo muda" do 538. Sai da mesma
  simulação da projeção, separada por resultado (`engine/impacto.mjs`): não há simulação extra.
- Para cada time vale a métrica que mais muda com aquele jogo: NFL playoffs, título da divisão ou bye; NBA
  playoffs ou top 6; ligas título, vaga na Champions, vaga europeia ou rebaixamento; UEFA top 8, mata-mata ou
  título; Copa passar de fase ou ganhar o grupo.
- Os dois times do jogo aparecem se a variação passar de 2 erros de Monte Carlo; até dois outros times, se
  passar de 3 pontos e de 3 erros. Só na projeção publicada (a Action); o "e se" no aparelho não recalcula.

## Bilheteria

Pedido do Henrique (23/12/2026): uma aba de box office com a competição do podcast The Town e as melhores estimativas por
filme que vai estrear ou dos maiores do ano.

- Competição: o draft anual de Matt Belloni e Lucas Shaw. Sete filmes para cada um, em escolhas alternadas, e uma bomba (orçamento
  de US$ 100 milhões ou mais) que cada um empurra para o outro; vence a soma de bilheteria mundial menos orçamento de
  produção. Escolhas em `data/bilheteria/draft.csv`, à mão, tiradas do resumo do episódio de 19/1/2026. O podcast não diz se a
  conta para em 31/12: aqui vale a bilheteria final. O draft de 2027 é ao vivo em 5/1/2027; quando sair, basta acrescentar as
  16 linhas com `ano` 2027 e a tela troca "Montar o 2027" pelo placar oficial.
- Fonte dos números: o quadro de informações do artigo de cada filme na Wikipédia em inglês (orçamento, bilheteria mundial, estreia,
  distribuidora) e o resumo (gênero e filmes anteriores da série). A seleção vem de "List of American films of AAAA", só
  distribuidoras de circuito amplo. Quando o resumo não cita o filme anterior, a ligação é pelo título ("Toy Story 5" → "Toy Story 4").
- Interesse: visitas ao artigo antes da estreia (API pública da Wikimedia, desde 2015), medidas com a mesma antecedência nos
  filmes do passado. O histórico roda na Action `bilheteria-historico.yml`.
- Modelo: ridge no logaritmo da bilheteria, com peso que cai pela metade a cada 10 anos, sem os filmes da pandemia (15/2/2020 a
  31/7/2021), de streaming e documentários. Um ajuste por antecedência e por haver ou não orçamento. O tamanho do erro é
  outra regressão (filme de série erra menos que original).
- Em cartaz: a parcial vezes a curva típica do dia, medida nas versões antigas dos artigos (`scripts/bilheteria/curva.mjs`), juntada
  com a previsão de antes da estreia pela precisão de cada uma. Fim de ano pesa mais entre si, e o tamanho da parcial conta: quem abre
  gigante gasta mais do total no começo (Doomsday sem isso ia a US$ 3,1 bi; com isso, US$ 2,2 bi). São 45 filmes de US$ 150 milhões ou mais.
- Filme anterior ainda em cartaz entra pela bilheteria final projetada (Secret Wars usa a projeção de Doomsday).
- Palpites do The Direct (`palpites.csv`): na primeira versão só apareciam ao lado; desde 23/12 entram na conta (abaixo).
- Continuações e filmes sem série têm regressões separadas (melhora o caso típico das continuações). As visitas só entram a até 90 dias da
  estreia ou quando não há orçamento: fora disso o backtest não mostrou ganho. Artigo com menos de 300 visitas por dia na semana da
  estreia mudou de nome e tem as visitas descartadas.
- Porteira: em cada antecedência (180, 60 e 7 dias) o erro tem de ser menor que o da conta simples (repetir o filme anterior da
  série, ou orçamento vezes o fator mediano) e a faixa de 80% tem de cobrir entre 70% e 92%.
- 23/12, Zelda em US$ 86 mi (reclamação do Henrique): sem filme anterior e sem orçamento divulgado, o modelo o tratava como roteiro
  original qualquer. Duas correções, medidas no backtest:
  - Fama da obra de origem (campo `based_on` do artigo; visitas em `data/bilheteria/origens.csv`, nos 90 dias que terminam 180 dias
    antes da estreia). Em lançamentos de estúdio grande tirados de obra famosa e sem orçamento, tira o viés (o real saía 60% acima do
    previsto; agora 5%) e baixa o rmse de 1,25 para 1,14. Com orçamento conhecido não melhora nada, então só entra sem ele.
  - Palpites do The Direct (`data/bilheteria/palpites.csv`, listas de dezembro de 2022 a 2026, à mão). Nos 37 filmes já encerrados, erro
    típico ×1,44 contra ×1,75 do modelo. A mistura tem peso, viés e desvio por mínimos quadrados nos passados, com o palpite em no
    máximo 80% (sem o teto ele levaria tudo e nada que acontece depois de dezembro mudaria a previsão). Testada deixando um ano de fora:
    ×1,29 (rmse 0,585; sem o teto, 0,551). Ressalva: 37 filmes de quatro listas é pouco, e a lista é só dos maiores. Em dezembro, acrescentar a lista nova.
- 24/12, revisão dos filmes de 2027 um a um (pergunta do Henrique depois do Zelda). O que saiu dela:
  - `data/bilheteria/manual.csv`, revisão à mão: filmes que a lista anual da Wikipédia não traz ou que não têm artigo, datas que faltam no
    artigo e o filme anterior quando o resumo não o liga. `sem_data` marca filme sem estreia oficial (entra em 31/12 do ano provável).
  - Artigo renomeado perdia palpite e visitas (Sonic 4, Simpsons). A ingestão agora leva o nome novo aos outros arquivos e guarda o antigo em
    `renomeados.csv`, porque a Wikimedia conta as visitas por título.
  - Gênero: ponto no título ("vs.", "Mr.") cortava a frase lida, e o filme ficava sem gênero.
  - Estúdio de animação (Pixar, Disney, Illumination, DreamWorks): sem orçamento, os originais deles saíam 51% acima do previsto; com o
    campo `casa`, passam a sair 19% abaixo e o rmse cai de 0,91 para 0,85 (32 filmes, 2012–2026). Com orçamento piora, então só entra sem ele.
  - Continuações conferidas contra 2012–2026: sem viés, ficam como o modelo diz.
  - Vandalismo: filme que já estreou e tem bilheteria não volta a ter estreia futura (Dolittle, de 2020, apareceu em 2027).
