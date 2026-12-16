// Backtest da NFL: probabilidade de antes do jogo contra o resultado, 2005–2025 (1999–2004
// aquecem o Elo). Compara o Elo puro, o Elo com QB e a linha de Las Vegas (convertida em
// probabilidade pela mesma escala de 25 pontos de Elo por ponto de linha).
//
// Porteira: o modelo publicado (Elo + QB) não pode ter perda logarítmica pior que o Elo puro.
//
//   node eval/nfl_backtest.mjs            tabela por modelo e calibração
//   node eval/nfl_backtest.mjs --porteira sai com erro se a porteira não fechar
import { readFileSync } from 'node:fs';
import { prepararJogos, prepararQbs } from '../engine/nfl/dados.mjs';
import { replay } from '../engine/nfl/replay.mjs';
import { PADRAO, probElo } from '../engine/nfl/modelo.mjs';

const ler = (f) => readFileSync(new URL(`../data/nfl/${f}`, import.meta.url), 'utf8');
const jogos = prepararJogos(ler('jogos.csv'));
const qbs = prepararQbs(ler('qbs.csv'));
const DE = 2005, ATE = 2025;

function medir(prevs) {
  let brier = 0, log = 0, acerto = 0;
  for (const p of prevs) {
    const q = Math.min(Math.max(p.prob, 1e-6), 1 - 1e-6);
    brier += (q - p.res) ** 2;
    log -= p.res * Math.log(q) + (1 - p.res) * Math.log(1 - q);
    acerto += (q > 0.5 ? 1 : 0) === p.res ? 1 : q === 0.5 ? 0.5 : 0;
  }
  const n = prevs.length;
  return { n, brier: brier / n, log: log / n, acerto: acerto / n };
}

const janela = (prevs) => prevs.filter((p) => p.temporada >= DE && p.temporada <= ATE);

export function avaliar(p) {
  return medir(janela(replay(jogos, qbs, p).previsoes));
}

const modelos = {
  'Elo puro': { ...PADRAO, usarQb: false },
  'Elo + QB (publicado)': PADRAO
};
const linhas = [];
for (const [nome, p] of Object.entries(modelos)) linhas.push([nome, avaliar(p)]);

// Las Vegas: spread_line é a vantagem do mandante em pontos.
const vegas = janela(replay(jogos, qbs, PADRAO).previsoes).filter((p) => p.linha_vegas !== null)
  .map((p) => ({ ...p, prob: probElo(p.linha_vegas * PADRAO.pontosPorElo) }));
linhas.push(['Las Vegas (referência)', medir(vegas)]);

console.log(`NFL ${DE}–${ATE}`);
console.log('modelo'.padEnd(26), 'jogos', ' brier ', ' log  ', 'acerto');
for (const [nome, m] of linhas) {
  console.log(nome.padEnd(26), String(m.n).padStart(5), m.brier.toFixed(4), m.log.toFixed(4), (m.acerto * 100).toFixed(1) + '%');
}

// Calibração do publicado em faixas de 10 pp.
const prevs = janela(replay(jogos, qbs, PADRAO).previsoes);
console.log('\ncalibração (mandante): faixa, jogos, previsto, ocorrido');
for (let f = 0; f < 10; f++) {
  const b = prevs.filter((p) => p.prob >= f / 10 && p.prob < (f + 1) / 10);
  if (!b.length) continue;
  const prev = b.reduce((s, p) => s + p.prob, 0) / b.length;
  const oc = b.reduce((s, p) => s + p.res, 0) / b.length;
  console.log(`${f * 10}–${f * 10 + 10}%`.padEnd(8), String(b.length).padStart(5), (prev * 100).toFixed(1).padStart(6), (oc * 100).toFixed(1).padStart(6));
}

if (process.argv.includes('--porteira')) {
  const [puro, qb] = [linhas[0][1], linhas[1][1]];
  if (qb.log > puro.log) {
    console.error(`\nPorteira aberta: Elo + QB (${qb.log.toFixed(4)}) pior que Elo puro (${puro.log.toFixed(4)})`);
    process.exit(1);
  }
  console.log('\nPorteira fechada: Elo + QB não piora o Elo puro.');
}
