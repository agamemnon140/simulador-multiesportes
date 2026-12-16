// Backtest do modelo de pontos no saque (etapa 2): chance de vitória pelo saque e devolução
// (cadeia de Markov), comparada ao Elo publicado e a misturas dos dois (média em log-odds).
// O peso da mistura é escolhido em 2010–2017 e conferido de 2018 em diante.
//
//   node eval/atp_pontos.mjs              tabela
//   node eval/atp_pontos.mjs --porteira   sai com erro se a mistura escolhida piorar o Elo
import { carregarHistorico } from '../engine/atp/historico.mjs';
import { replay } from '../engine/atp/replay.mjs';
import { PADRAO } from '../engine/atp/modelo.mjs';
import { novoEstadoSaque, probSaque, atualizarSaque, PADRAO_SAQUE } from '../engine/atp/saque.mjs';
import { tipoPlacar } from '../engine/atp/dados.mjs';

const partidas = carregarHistorico(new URL('../data/atp/', import.meta.url));
const DE = '2010-01-01', CORTE = '2018-01-01';
const elo = new Map(replay(partidas, PADRAO, { guardar: true }).previsoes.map((x) => [x.id, x.prob]));

export function prevSaque(p = PADRAO_SAQUE) {
  const e = novoEstadoSaque(p);
  const out = [];
  for (const m of partidas) {
    if (tipoPlacar(m.placar) === 'wo') continue;
    if (m.data >= DE && elo.has(m.id)) out.push({ id: m.id, data: m.data, slam: m.melhor_de === 5, pts: probSaque(e, m.vencedor_id, m.perdedor_id, m.superficie, m.melhor_de), elo: elo.get(m.id) });
    atualizarSaque(e, m);
  }
  return out;
}
const logit = (p) => Math.log(p / (1 - p));
const mistura = (x, w) => 1 / (1 + Math.exp(-(w * logit(Math.min(Math.max(x.pts, 1e-4), 1 - 1e-4)) + (1 - w) * logit(x.elo))));
const log = (xs, f) => xs.reduce((s, x) => s - Math.log(Math.min(Math.max(f(x), 1e-6), 1 - 1e-6)), 0) / xs.length;
const acerto = (xs, f) => xs.filter((x) => f(x) > 0.5).length / xs.length;

export function avaliarSaque(p) {
  const xs = prevSaque(p);
  return { dentro: log(xs.filter((x) => x.data < CORTE), (x) => x.pts), fora: log(xs.filter((x) => x.data >= CORTE), (x) => x.pts) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const xs = prevSaque();
  const dentro = xs.filter((x) => x.data < CORTE), fora = xs.filter((x) => x.data >= CORTE);
  const pesos = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];
  const melhor = pesos.reduce((b, w) => (log(dentro, (x) => mistura(x, w)) < log(dentro, (x) => mistura(x, b)) ? w : b), 0);
  if (Math.abs(melhor - PADRAO_SAQUE.peso) > 1e-9) console.warn(`aviso: o peso publicado (${PADRAO_SAQUE.peso}) não é o melhor de 2010–2017 (${melhor})`);
  const f = (v, c = 4) => v.toFixed(c).replace('.', ',');
  console.log(`ATP: Elo × pontos no saque, ${xs.length} partidas desde ${DE.slice(0, 4)}`);
  console.log('peso dos pontos   log 2010–17  log 2018+  log Slams 2018+  acerto 2018+');
  for (const w of pesos) {
    const g = (x) => mistura(x, w);
    console.log(`${f(w, 1).padStart(15)}   ${f(log(dentro, g))}       ${f(log(fora, g))}     ${f(log(fora.filter((x) => x.slam), g))}         ${f(acerto(fora, g) * 100, 1)}%${w === melhor ? '  ← escolhido' : ''}`);
  }
  if (process.argv.includes('--porteira')) {
    if (log(fora, (x) => mistura(x, melhor)) > log(fora, (x) => x.elo)) { console.error('PORTEIRA FECHADA: a mistura piora o Elo fora da amostra'); process.exit(1); }
    console.log('porteira aberta');
  }
}
