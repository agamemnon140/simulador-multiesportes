// Backtest da ATP: chance de antes da partida contra o resultado, 2010 em diante (1968–2009
// aquecem o Elo). Compara Elo geral, Elo de superfície, a mistura publicada, a mistura sem o
// ajuste de melhor de 5 e, como referência, o ranking da ATP (quem está à frente vence).
//
// Porteira: o publicado não pode ter perda logarítmica pior que o Elo geral, que o Elo do 538
// sem a calibração nem que o modelo sem a curva de idade, nos dois períodos (2010–2017, onde a calibração foi medida, e 2018 em
// diante, fora da amostra).
//
//   node eval/atp_backtest.mjs              tabela por modelo e calibração
//   node eval/atp_backtest.mjs --porteira   sai com erro se a porteira não fechar
// Precisa da base em data/atp/cache/ (node scripts/atp/ingerir.mjs --historico).
import { carregarHistorico } from '../engine/atp/historico.mjs';
import { replay } from '../engine/atp/replay.mjs';
import { PADRAO } from '../engine/atp/modelo.mjs';

const DIR = new URL('../data/atp/', import.meta.url);
const partidas = carregarHistorico(DIR);
const DE = '2010-01-01';

// A chance guardada é a do vencedor: perda log = -ln(p), Brier = (1 − p)², acerto = p > 0,5.
export function medir(prevs) {
  let brier = 0, log = 0, acerto = 0;
  for (const x of prevs) {
    const q = Math.min(Math.max(x.prob, 1e-6), 1 - 1e-6);
    brier += (1 - q) ** 2; log -= Math.log(q); acerto += q > 0.5 ? 1 : q === 0.5 ? 0.5 : 0;
  }
  const n = prevs.length;
  return { n, brier: brier / n, log: log / n, acerto: acerto / n };
}
const janela = (prevs, f = () => true) => prevs.filter((x) => x.data >= DE && f(x));
export const avaliar = (p, f) => medir(janela(replay(partidas, p, { guardar: true }).previsoes, f));

const modelos = {
  'Elo geral': { ...PADRAO, pesoSuperficie: 0 },
  'Elo de superfície': { ...PADRAO, pesoSuperficie: 1 },
  'Elo 538 sem calibração': { ...PADRAO, escala: 1 },
  'Sem ajuste de melhor de 5': { ...PADRAO, ajusteMelhorDe5: false },
  'Sem curva de idade': { ...PADRAO, fatorIdade: 0 },
  'Publicado': PADRAO
};
const CORTE = '2018-01-01';
const linhas = [];
const res = {};
const base = replay(partidas, PADRAO, { guardar: true }).previsoes;
for (const [nome, p] of Object.entries(modelos)) {
  const prevs = p === PADRAO ? base : replay(partidas, p, { guardar: true }).previsoes;
  res[nome] = { todas: medir(janela(prevs)), slams: medir(janela(prevs, (x) => x.melhor_de === 5)),
    dentro: medir(janela(prevs, (x) => x.data < CORTE)), fora: medir(janela(prevs, (x) => x.data >= CORTE)) };
  linhas.push([nome, res[nome]]);
}
// Ranking: acerta quando o mais bem colocado vence (só partidas com os dois ranqueados).
const comRank = janela(base, (x) => x.v_rank && x.p_rank);
const acertoRank = comRank.filter((x) => x.v_rank < x.p_rank).length / comRank.length;

const f = (x, c = 4) => x.toFixed(c).replace('.', ',');
console.log(`ATP, partidas de nível ATP de ${DE.slice(0, 4)} a ${base.at(-1).data.slice(0, 4)}`);
console.log('modelo'.padEnd(26), 'partidas', ' brier ', ' log  ', 'acerto', ' | log 2010–17  log 2018+  log Slams');
for (const [nome, { todas: m, slams: s, dentro, fora }] of linhas) {
  console.log(nome.padEnd(26), String(m.n).padStart(8), f(m.brier), f(m.log), f(m.acerto * 100, 1) + '%', ' |', '  ' + f(dentro.log), '     ' + f(fora.log), '    ' + f(s.log));
}
console.log('Ranking ATP (referência)'.padEnd(26), String(comRank.length).padStart(8), '   –      –  ', f(acertoRank * 100, 1) + '%');

// Calibração do publicado, por faixa de chance do favorito.
const faixas = [0.5, 0.6, 0.7, 0.8, 0.9, 1.01];
console.log('\ncalibração (publicado): faixa do favorito → previsto / ocorreu');
const jb = janela(base);
for (let i = 0; i < faixas.length - 1; i++) {
  const g = jb.map((x) => ({ fav: Math.max(x.prob, 1 - x.prob), ok: x.prob >= 0.5 })).filter((x) => x.fav >= faixas[i] && x.fav < faixas[i + 1]);
  const prev = g.reduce((s, x) => s + x.fav, 0) / g.length;
  const oc = g.filter((x) => x.ok).length / g.length;
  console.log(`  ${f(faixas[i] * 100, 0)}–${f(Math.min(100, faixas[i + 1] * 100), 0)}%: ${String(g.length).padStart(6)} partidas, ${f(prev * 100, 1)}% / ${f(oc * 100, 1)}%`);
}

if (process.argv.includes('--porteira')) {
  const pub = res['Publicado'];
  const erros = [];
  for (const ref of ['Elo geral', 'Elo 538 sem calibração', 'Sem curva de idade']) {
    for (const per of ['dentro', 'fora']) {
      if (pub[per].log > res[ref][per].log) erros.push(`publicado (${f(pub[per].log)}) pior que ${ref} (${f(res[ref][per].log)}) em ${per === 'dentro' ? '2010–2017' : '2018+'}`);
    }
  }
  if (erros.length) { console.error('PORTEIRA FECHADA: ' + erros.join('; ')); process.exit(1); }
  console.log('\nporteira aberta');
}
