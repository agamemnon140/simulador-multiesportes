// Lê data/nba/ em objetos prontos para o motor (recebe texto: serve ao Node e ao navegador).
import { lerCsv } from '../csv.mjs';
import { ESTATS } from './jogadores.mjs';

// Só as 30 franquias (a ESPN mistura amistosos com clubes de fora e o All-Star).
const franquia = (id) => +id >= 1 && +id <= 30;

export function prepararJogos(texto) {
  return lerCsv(texto).filter((j) => franquia(j.casa) && franquia(j.fora)).map((j) => ({
    ...j,
    temporada: +j.temporada,
    neutro: j.neutro === '1',
    placar_casa: j.placar_casa === '' ? null : +j.placar_casa,
    placar_fora: j.placar_fora === '' ? null : +j.placar_fora
  })).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1));
}

// Índice jogo → linhas de box score.
export function prepararLinhas(textos) {
  const idx = {};
  for (const texto of textos) {
    for (const l of lerCsv(texto)) {
      l.min = +l.min; l.pm = +l.pm;
      for (const k of [...ESTATS, 'fgm', 'tpa', 'ftm']) l[k] = +l[k];
      (idx[l.jogo] ??= []).push(l);
    }
  }
  return idx;
}
