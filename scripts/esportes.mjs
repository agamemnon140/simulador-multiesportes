// Registro das abas que têm projeção. Cada esporte entra com UMA linha aqui, apontando para
// scripts/<id>/projetar.mjs, que exporta `projetar()` e devolve um objeto com:
//   esporte, temporada, atualizado   (identificação; `atualizado` = data do último resultado)
//   previsoes   [{ jogo, ... }]      o que entra em data/<id>/previsoes.jsonl
//   evolucao    { chave: {...} }     o que entra em data/<id>/evolucao.json, uma vez por data
//   ...                              o resto vai inteiro para data/<id>/projecao.json
export const ESPORTES = {
  nfl: () => import('./nfl/projetar.mjs'),
  nba: () => import('./nba/projetar.mjs'),
  'copa-feminina': () => import('./copa-feminina/projetar.mjs'),
  futebol: () => import('./futebol/projetar.mjs'),
  atp: () => import('./atp/projetar.mjs'),
  f1: () => import('./f1/projetar.mjs'),
  f2: () => import('./f2/projetar.mjs'),
  xadrez: () => import('./xadrez/projetar.mjs'),
  aoe2: () => import('./aoe2/projetar.mjs'),
  oscar: () => import('./oscar/projetar.mjs'),
  bilheteria: () => import('./bilheteria/projetar.mjs')
};
