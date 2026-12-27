// Backtest da NBA: probabilidade de antes do jogo contra o resultado, temporadas 2022 a 2026
// (fora da amostra dos pesos da nota de jogador, que usa 2016–2021). Compara o Elo puro do 538
// com o Elo misturado à força dos jogadores, e variações dos pesos.
//
// Porteira: o publicado (Elo + jogadores) não pode ter perda logarítmica pior que o Elo puro.
//
//   node eval/nba_backtest.mjs            tabela por peso e calibração
//   node eval/nba_backtest.mjs --porteira sai com erro se a porteira não fechar
import { readFileSync, readdirSync } from 'node:fs';
import { prepararJogos, prepararLinhas } from '../engine/nba/dados.mjs';
import { replay } from '../engine/nba/replay.mjs';
import { confDaSigla } from '../engine/nba/times.mjs';
import { PADRAO } from '../engine/nba/modelo.mjs';

const DIR = new URL('../data/nba/', import.meta.url);
const jogos = prepararJogos(readFileSync(new URL('jogos.csv', DIR), 'utf8'));
const linhas = prepararLinhas(readdirSync(new URL('jogadores/', DIR)).filter((f) => f.endsWith('.csv'))
  .map((f) => readFileSync(new URL(`jogadores/${f}`, DIR), 'utf8')));
const coef = JSON.parse(readFileSync(new URL('coeficientes.json', DIR), 'utf8'));
const conf = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('times.json', DIR), 'utf8')))
  .map(([t, x]) => [t, confDaSigla(x.sigla)]).filter(([, c]) => c));
const DE = 2022, ATE = 2026;

function medir(prevs, campo) {
  let brier = 0, log = 0, acerto = 0;
  for (const p of prevs) {
    const q = Math.min(Math.max(p[campo], 1e-6), 1 - 1e-6);
    brier += (q - p.res) ** 2;
    log -= p.res * Math.log(q) + (1 - p.res) * Math.log(1 - q);
    acerto += (q > 0.5 ? 1 : 0) === p.res ? 1 : 0;
  }
  const n = prevs.length;
  return { n, brier: brier / n, log: log / n, acerto: acerto / n };
}
const janela = (prevs) => prevs.filter((p) => p.temporada >= DE && p.temporada <= ATE && p.com_jogadores);

const linha = (nome, m) => console.log(nome.padEnd(30), String(m.n).padStart(6), m.brier.toFixed(4), m.log.toFixed(4), (m.acerto * 100).toFixed(1) + '%');
console.log(`NBA ${DE}–${ATE}`);
console.log('modelo'.padEnd(30), ' jogos', ' brier ', ' log  ', 'acerto');
const base = janela(replay(jogos, linhas, coef, { conf }).previsoes);
const elo = medir(base, 'prob_elo');
linha('Elo puro (538)', elo);
const publicado = medir(base, 'prob');
linha(`Elo + jogadores (publicado)`, publicado);
if (!process.argv.includes('--porteira')) {
  for (const [pesoElo, eloPorForca] of [[1, 0], [0.5, 40], [0.5, 100], [0, 70]]) {
    const m = medir(janela(replay(jogos, linhas, coef, { conf, p: { ...PADRAO, pesoElo, eloPorForca } }).previsoes), 'prob');
    linha(`  Elo×${pesoElo} + força×${eloPorForca}`, m);
  }
}

console.log('\ncalibração do publicado (mandante): faixa, jogos, previsto, ocorrido');
for (let f = 0; f < 10; f++) {
  const b = base.filter((p) => p.prob >= f / 10 && p.prob < (f + 1) / 10);
  if (!b.length) continue;
  const prev = b.reduce((s, p) => s + p.prob, 0) / b.length;
  const oc = b.reduce((s, p) => s + p.res, 0) / b.length;
  console.log(`${f * 10}–${f * 10 + 10}%`.padEnd(8), String(b.length).padStart(5), (prev * 100).toFixed(1).padStart(6), (oc * 100).toFixed(1).padStart(6));
}

if (process.argv.includes('--porteira')) {
  if (publicado.log > elo.log) {
    console.error(`\nPorteira aberta: Elo + jogadores (${publicado.log.toFixed(4)}) pior que Elo puro (${elo.log.toFixed(4)})`);
    process.exit(1);
  }
  console.log('\nPorteira fechada: Elo + jogadores não piora o Elo puro.');
}
