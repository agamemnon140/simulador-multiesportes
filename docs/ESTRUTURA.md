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

## Convenções

- Tudo em português: nomes de arquivo, funções, variáveis, textos da tela e commits.
- Simulação determinística (semente fixa): os mesmos dados dão os mesmos arquivos, e a
  Action não grava nada.
- Fonte que recusa ou muda de formato falha a ingestão daquele esporte; não se contorna.
