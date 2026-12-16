// Carrega a base inteira para o backtest e para refazer a base do Elo: os anos fechados de
// data/atp/cache/ (baixados com `ingerir.mjs --historico`) e, depois deles, data/atp/partidas.csv.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../csv.mjs';
import { enxugar, prepararPartidas } from './dados.mjs';

export function carregarHistorico(dirDados, { ateAno = 2025, comTemporada = true } = {}) {
  const todas = [];
  for (let ano = 1968; ano <= ateAno; ano++) {
    const arq = new URL(`cache/${ano}.csv`, dirDados);
    if (!existsSync(arq)) throw new Error(`falta data/atp/cache/${ano}.csv: rode node scripts/atp/ingerir.mjs --historico`);
    const doAno = lerCsv(readFileSync(arq, 'utf8')).map(enxugar).filter(Boolean);
    doAno.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.ordem - b.ordem));
    todas.push(...doAno.map((p) => ({ ...p, chave: +p.chave || null, v_rank: p.v_rank || null, p_rank: p.p_rank || null })));
  }
  const arqT = new URL('partidas.csv', dirDados);
  if (comTemporada && existsSync(arqT)) todas.push(...prepararPartidas(readFileSync(arqT, 'utf8'), lerCsv).filter((p) => p.data > `${ateAno}-12-31`));
  return todas;
}
