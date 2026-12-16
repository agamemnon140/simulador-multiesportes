// Backtest do modelo das seleções femininas: cada jogo previsto com a força da véspera.
//
//   node eval/copa-feminina_backtest.mjs             tabela de perda logarítmica e Brier
//   node eval/copa-feminina_backtest.mjs --porteira  sai com erro se o modelo adotado não bate
//                                                    o ponto de partida (o motor do Brasileirão
//                                                    sem ajuste) nos jogos de 2018 em diante
//
// Parâmetros escolhidos com 2007–2017; 2018–2026 é a conferência fora da amostra.
import { readFileSync } from 'node:fs';
import { prepararJogos, rodar, PADRAO, BASE_BRASILEIRAO } from '../engine/copa-feminina/modelo.mjs';
import { medir } from '../engine/futebol/forca.mjs';

const jogos = prepararJogos(readFileSync(new URL('../data/copa-feminina/jogos.csv', import.meta.url), 'utf8'));
const FINAIS = /^(FIFA World Cup|Olympic Games|UEFA Euro|AFC Asian Cup|Copa América|CONCACAF (Gold Cup|Championship)|African Championship|Africa Cup of Nations)$/;
const PERIODOS = [['2007-01-01', '2018-01-01', 'ajuste 2007–2017'], ['2018-01-01', '2100-01-01', 'conferência 2018–2026']];
const RECORTES = [
  ['oficiais', (j) => !j.amistoso],
  ['torneios finais', (j) => FINAIS.test(j.torneio)],
  ['Copas do Mundo', (j) => j.torneio === 'FIFA World Cup']
];

// Climatologia: a frequência de V/E/D do período de ajuste, separada por campo neutro ou não.
function climatologia(previsoes) {
  const f = { true: [0, 0, 0], false: [0, 0, 0] };
  for (const p of previsoes) if (p.jogo.data >= '2007' && p.jogo.data < '2018' && !p.jogo.amistoso) {
    f[p.jogo.neutro][p.jogo.gc > p.jogo.gf ? 0 : p.jogo.gc === p.jogo.gf ? 1 : 2]++;
  }
  return previsoes.map((p) => {
    const x = f[p.jogo.neutro], s = x[0] + x[1] + x[2];
    return { jogo: p.jogo, pH: x[0] / s, pD: x[1] / s, pA: x[2] / s };
  });
}

const modelos = {
  'climatologia': climatologia(rodar(jogos, PADRAO).previsoes),
  'motor do Brasileirão, sem ajuste': rodar(jogos, BASE_BRASILEIRAO).previsoes,
  'modelo adotado': rodar(jogos, PADRAO).previsoes
};

const res = {};
for (const [de, ate, rot] of PERIODOS) {
  console.log(`\n${rot}`);
  for (const [nr, filtro] of RECORTES) {
    const linhas = [];
    for (const [nm, prev] of Object.entries(modelos)) {
      const m = medir(prev.filter((p) => p.jogo.data >= de && p.jogo.data < ate && filtro(p.jogo)));
      res[`${rot}|${nr}|${nm}`] = m;
      linhas.push(`    ${nm.padEnd(34)} perda ${m.perda.toFixed(4)}  Brier ${m.brier.toFixed(4)}`);
    }
    console.log(`  ${nr} (${res[`${rot}|${nr}|modelo adotado`].n} jogos)\n${linhas.join('\n')}`);
  }
}

// Calibração do empate nos torneios finais da conferência: o empate é o que o Poisson mais erra.
const tf = modelos['modelo adotado'].filter((p) => p.jogo.data >= '2018' && FINAIS.test(p.jogo.torneio));
const empPrev = tf.reduce((s, p) => s + p.pD, 0) / tf.length, empReal = tf.filter((p) => p.jogo.gc === p.jogo.gf).length / tf.length;
console.log(`\nEmpates nos torneios finais de 2018 em diante: previstos ${(empPrev * 100).toFixed(1)}%, ocorridos ${(empReal * 100).toFixed(1)}%`);

if (process.argv.includes('--porteira')) {
  const r = 'conferência 2018–2026|oficiais|';
  const adot = res[r + 'modelo adotado'].perda, base = res[r + 'motor do Brasileirão, sem ajuste'].perda, clim = res[r + 'climatologia'].perda;
  if (!(adot < base && adot < clim)) {
    console.error(`porteira: o modelo adotado (${adot.toFixed(4)}) não bate o ponto de partida (${base.toFixed(4)}) e a climatologia (${clim.toFixed(4)})`);
    process.exit(1);
  }
  console.log('porteira: ok');
}
