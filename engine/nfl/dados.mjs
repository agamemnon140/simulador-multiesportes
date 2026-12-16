// Lê data/nfl/ em objetos prontos para o motor. Funciona no Node (arquivos) e no navegador
// (texto já carregado), por isso recebe o texto dos CSVs.
import { lerCsv } from '../csv.mjs';

const NUM_QB = ['cmp', 'att', 'yds', 'td', 'int', 'sacks', 'car', 'rush_yds', 'rush_td'];

export function prepararJogos(textoJogos) {
  return lerCsv(textoJogos).map((j) => ({
    ...j,
    temporada: +j.temporada,
    semana: +j.semana,
    neutro: j.neutro === '1',
    placar_casa: j.placar_casa === '' ? null : +j.placar_casa,
    placar_fora: j.placar_fora === '' ? null : +j.placar_fora,
    linha_vegas: j.linha_vegas === '' ? null : +j.linha_vegas
  })).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1));
}

// Índice "jogo|time" → linha do QB titular.
export function prepararQbs(textoQbs) {
  const idx = {};
  for (const q of lerCsv(textoQbs)) {
    for (const k of NUM_QB) q[k] = +q[k];
    idx[`${q.jogo}|${q.time}`] = q;
  }
  return idx;
}
