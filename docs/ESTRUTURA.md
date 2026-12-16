# Estrutura: como uma aba se encaixa

Cada esporte vive em pastas próprias e toca os arquivos comuns só em uma linha de registro.
Assim as abas podem ser feitas em paralelo, cada uma no seu branch, sem conflito.

| Onde | O que vai | Comum? |
|---|---|---|
| `engine/<id>/` | Modelo, replay dos resultados reais e Monte Carlo. Sem dependências, roda no Node e no navegador. Toda função estocástica recebe `rnd` (`engine/rng.mjs`) | Não |
| `scripts/<id>/ingerir.mjs` | Baixa a fonte e grava tabelas enxutas em `data/<id>/` | Não |
| `scripts/<id>/projetar.mjs` | Exporta `projetar()`; contrato abaixo | Não |
| `data/<id>/` | Dados ingeridos e as três saídas da projeção | Não |
| `eval/<id>_*.mjs` | Backtests. Cada modelo tem uma porteira (`--porteira` sai com erro se a camada nova piora a base) | Não |
| `test/<id>/*.test.mjs` | Testes do motor (`node --test`) | Não |
| `app/abas/<id>/` | Componente da aba (`export default`), worker do "e se" | Não |
| `scripts/esportes.mjs` | Uma linha: `<id>: () => import('./<id>/projetar.mjs')` | Sim |
| `app/esportes.js` | Uma linha: `{ id, nome, pronto: true, Componente: lazy(...) }` | Sim |
| `.github/workflows/publicar.yml` | Um passo de ingestão com `continue-on-error: true` | Sim |
| `.github/workflows/ci.yml` | Um passo com a porteira do esporte | Sim |
| `README.md`, `docs/DECISOES.md` | Uma linha na tabela de estado; a seção do esporte | Sim |

Comuns a todas as abas: `engine/rng.mjs`, `engine/csv.mjs`, `app/comum/` (formatos, célula de
probabilidade, seletor segmentado, gráfico de evolução) e `app/estilo.css`. Mudança nesses
arquivos é mudança para todas as abas: faça num PR à parte.

## Contrato de `projetar()`

Devolve um objeto. `scripts/projetar.mjs --gravar` separa três chaves e grava o resto inteiro
em `data/<id>/projecao.json`, que a aba importa direto:

- `esporte`, `temporada`, `atualizado` (data do último resultado, AAAA-MM-DD), `n` (simulações).
- `previsoes`: lista de `{ jogo, ... }` acrescentada a `data/<id>/previsoes.jsonl` com
  `dados_ate`. Só acrescenta; é o arquivo que mede o modelo depois.
- `evolucao`: `{ chave: { campo: valor } }`, um ponto por data em `data/<id>/evolucao.json`,
  que `app/comum/Evolucao.jsx` desenha.

Para o "e se", inclua no `projecao.json` o estado do modelo e os jogos da temporada, e rode no
worker a mesma função de simulação do motor.

## Escudos e ajustes

- `app/comum/Escudo.jsx`: `<Escudo src={logoNBA(sigla)} />` põe o logo ao lado do nome. As URLs
  apontam para as fontes (CDN da ESPN para NFL, NBA e clubes; mídia da F1; flagcdn para as
  bandeiras, tirado do emoji); nada é copiado para o repo. `src` aceita uma lista, tentada em
  ordem; se nada carrega, fica um espaço do mesmo tamanho (ou `reserva`).
- `app/ajustes/`: aba de Ajustes (engrenagem no fim da barra), salva no localStorage. Põe
  `data-esquema` e `data-tema` no `<html>`; as cores de cada esquema (Súmula, Gramado,
  Canarinho, Noite e laranja, Vinho; claro e escuro) estão no topo de `app/estilo.css`.
  Use só as variáveis: `--marinho`/`--sobre-estrutura` (topo), `--acento`/`--sobre-acento`
  (marca, botões, fixados), `--bom-lo`/`--bom-hi` (escala de chance, `CelProb`), `--pos`/`--neg`.
  Nunca cor fixa, e nunca `#fff` sobre `--acento` (no Súmula escuro o acento é branco).
  Aba nova: ponha o ícone em `ICONES` de `app/ajustes/ajustes.js`.
- Tabelas: marque a célula do nome com `className="fixa"`. `app/comum/fixarColunas.js` fixa
  sozinho essa coluna, as anteriores (posição) e os títulos delas ao rolar de lado.
- Toda tabela é reordenável tocando no título (`app/comum/ordenarTabelas.js`: maior para menor,
  inverte, volta à ordem da aba). Colunas que a aba já ordena (`th.clicavel`) seguem com a aba e
  ganham o toque que inverte. `data-sem-ordem` na `<table>` desliga. A célula do nome ocupa a
  sobra da largura e as de chance têm largura fixa, para as colunas ficarem iguais entre abas.
- Barra de abas: ícone + nome curto (`CURTOS` em `app/ajustes/ajustes.js`), todas da mesma largura.

## Convenções

- Tudo em português: nomes de arquivo, funções, variáveis, textos da tela e commits.
- Simulação determinística (semente fixa): os mesmos dados dão os mesmos arquivos, e a
  Action não grava nada.
- Fonte que recusa ou muda de formato falha a ingestão daquele esporte; não se contorna.

## Seções padrão de cada aba

Toda aba tem, nesta ordem, as seções abaixo (no seletor `Segmentado` do topo), como no
`brasileirao-2027`. Seções próprias do esporte (QBs, Elencos, Chave, Pilotos…) entram entre
"Uma temporada" e "Evolução".

| Seção | O que mostra | De onde vem |
|---|---|---|
| Chances | A projeção: cada time/jogador com as chances de cada fase, colunas ordenáveis, células coloridas (`CelProb`). Reflete o "e se" quando há cenário | `projecao.json` ou o worker |
| Classificação | A tabela real de hoje, só com resultados disputados, no formato oficial do esporte (divisões, conferências, ranking, pontos do campeonato). Marca as zonas (playoffs, play-in, rebaixamento, vagas) | `projecao.classificacao`, calculada em `projetar()` |
| Jogos | Próximos jogos com a chance de cada lado e o "e se" (tocar para fixar o vencedor); últimos resultados | `projecao.proximos`, `projecao.resultados` |
| Uma temporada | Uma temporada sorteada inteira, do jogo de hoje ao campeão: classificação final e o caminho do mata-mata. Botão "Sortear outra temporada". Avisa que é um futuro possível, não o mais provável | o worker roda a simulação com `n = 1` e `rastro: true` e semente aleatória |
| Evolução | Linha da chance de cada time ao longo da temporada (título, playoffs…), com seletor de campo e de times | `evolucao.json`. Ao estrear a aba, preencha o passado com `projetar({ ate })` semana a semana, para o gráfico já nascer com a temporada inteira |
| Modelo | Como funciona, números do backtest, fontes | texto |

Contrato extra para isso:

- `projetar({ ate })`: com `ate` (AAAA-MM-DD), trata como não disputado tudo de `ate` em diante.
  É o que `node scripts/evolucao_retro.mjs <id>` usa para preencher `evolucao.json`.
- A função de simulação do motor aceita `rastro: true` (com `n: 1`) e devolve, além das chances,
  `rastro`: os resultados sorteados de cada jogo que faltava, a classificação final e as fases do
  mata-mata, para a seção "Uma temporada".
- `evolucao` pode ter mais de um campo por time (ex.: `{ playoffs, titulo }`); a seção deixa
  escolher qual.
