// Backtest do modelo de empate do xadrez: ajusta em todas as partidas de elite até 12 meses
// antes da última e mede nos 12 meses finais (fora da amostra), por ritmo. Compara
//   Elo puro       pontuação esperada do Elo, sem cor, com a taxa média de empates do ritmo
//   Elo + cor      o logit ordenado só com a vantagem das brancas (limiar de empate fixo no nível)
//   publicado      o logit ordenado completo (cor + empate que cresce com o nível)
// em perda logarítmica de três resultados (vitória, empate, derrota).
//
// Porteira: em cada ritmo com partidas suficientes, o publicado não pode perder do Elo puro.
//
//   node eval/xadrez_backtest.mjs            tabela por ritmo e calibração dos empates
//   node eval/xadrez_backtest.mjs --porteira sai com erro se a porteira não fechar
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { RITMOS, INICIAL, ajustar, probs, probsElo, perda } from '../engine/xadrez/modelo.mjs';
import { partidasElite, MIN_AJUSTE } from '../scripts/xadrez/projetar.mjs';

const arq = new URL('../data/xadrez/partidas.csv', import.meta.url);
const todas = existsSync(arq) ? partidasElite(lerCsv(readFileSync(arq, 'utf8'))) : [];
if (!todas.length) {
  console.log('Sem partidas em data/xadrez/partidas.csv: rode scripts/xadrez/ingerir.mjs. Porteira sem o que medir.');
  process.exit(0);
}
const ultima = todas.map((p) => p.data).sort().at(-1);
const corte = `${+ultima.slice(0, 4) - 1}${ultima.slice(4)}`;
const NOMES = { classico: 'Clássico', rapido: 'Rápido', blitz: 'Blitz' };
let aberta = false;

console.log(`Ajuste até ${corte}, teste de ${corte} a ${ultima} (partidas com média ${'>='} 2500)\n`);
console.log('ritmo'.padEnd(9), 'treino', ' teste', 'Elo puro', 'Elo + cor', 'publicado', 'empates (real)');
for (const r of RITMOS) {
  const treino = todas.filter((p) => p.ritmo === r && p.data < corte);
  const teste = todas.filter((p) => p.ritmo === r && p.data >= corte);
  if (treino.length < MIN_AJUSTE || teste.length < 200) {
    console.log(NOMES[r].padEnd(9), String(treino.length).padStart(6), String(teste.length).padStart(6), '  poucas partidas, fora da porteira');
    continue;
  }
  const taxa = treino.filter((p) => p.res === 0.5).length / treino.length;
  const pub = ajustar(treino, INICIAL[r]);
  const soCorFixo = ajustarFixo(treino, INICIAL[r]);
  const m = {
    elo: perda(teste, (rb, rp) => probsElo(taxa, rb, rp)),
    cor: perda(teste, (rb, rp) => probs(soCorFixo, rb, rp)),
    pub: perda(teste, (rb, rp) => probs(pub, rb, rp))
  };
  const empPrev = teste.reduce((s, p) => s + probs(pub, p.rb, p.rp).e, 0) / teste.length;
  const empReal = teste.filter((p) => p.res === 0.5).length / teste.length;
  console.log(NOMES[r].padEnd(9), String(treino.length).padStart(6), String(teste.length).padStart(6),
    m.elo.toFixed(4).padStart(8), m.cor.toFixed(4).padStart(9), m.pub.toFixed(4).padStart(9),
    `${(empPrev * 100).toFixed(1)}% (${(empReal * 100).toFixed(1)}%)`);
  console.log(' '.repeat(9), 'parâmetros publicados:', JSON.stringify(pub));
  calibracao(teste, pub);
  if (m.pub > m.elo) { aberta = true; console.error(`  porteira aberta em ${NOMES[r]}: ${m.pub.toFixed(4)} > ${m.elo.toFixed(4)}`); }
}

function ajustarFixo(ps, p0) {
  // ajuste com c1 = 0: as mesmas partidas, sem o efeito do nível no empate
  const p = ajustar(ps.map((x) => ({ ...x, rb: x.rb - (x.rb + x.rp) / 2 + 2600, rp: x.rp - (x.rb + x.rp) / 2 + 2600 })), p0);
  return { ...p, c1: 0 };
}

function calibracao(teste, p) {
  // empates por faixa de nível médio, previsto contra ocorrido
  const faixas = [[2500, 2600], [2600, 2700], [2700, 3000]];
  const txt = faixas.map(([a, b]) => {
    const f = teste.filter((x) => (x.rb + x.rp) / 2 >= a && (x.rb + x.rp) / 2 < b);
    if (!f.length) return null;
    const prev = f.reduce((s, x) => s + probs(p, x.rb, x.rp).e, 0) / f.length;
    const oc = f.filter((x) => x.res === 0.5).length / f.length;
    return `${a}+: ${(prev * 100).toFixed(0)}% prev. / ${(oc * 100).toFixed(0)}% real (${f.length})`;
  }).filter(Boolean).join(' · ');
  console.log(' '.repeat(9), 'empates por nível:', txt);
}

if (process.argv.includes('--porteira')) {
  if (aberta) process.exit(1);
  console.log('\nPorteira fechada: o modelo publicado não perde do Elo puro em nenhum ritmo.');
}
