// Backtest do modelo de partida de AoE2 nas partidas 1v1 da ladder de alto nível.
//
// Ajuste nas partidas mais antigas (70%), conferência nas mais novas (30%). Compara:
//   1. só o rating da ladder (Elo puro)
//   2. + força das civs por tipo de mapa
//   3. + afinidade do jogador com a civ
//   4. + desvio do jogador por tipo de mapa
// Porteira (--porteira): o modelo publicado não pode prever pior que o Elo puro.
// Grava o resultado em data/aoe2/backtest.json, que a seção Modelo mostra.
//
// Uso: node eval/aoe2_ladder.mjs [--porteira]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { LN10_400, sigmoide, perdaLog } from '../engine/aoe2/modelo.mjs';
import { forcaDasCivs } from '../engine/aoe2/civs.mjs';
import { tabelaDeMapas } from '../engine/aoe2/dados.mjs';
import { partidasLadder, perfis } from '../scripts/aoe2/projetar.mjs';

const arq = (f) => new URL(`../data/aoe2/${f}`, import.meta.url);
if (!existsSync(arq('ladder/partidas.csv'))) { console.log('sem partidas da ladder; nada a medir'); process.exit(0); }
const mapas = tabelaDeMapas(lerCsv(readFileSync(arq('mapas.csv'), 'utf8')));
const contas = lerCsv(readFileSync(arq('ladder/contas.csv'), 'utf8'));
const lp = new Map(contas.map((c) => [String(c.perfil), c.liquipedia || null]));
const quem = (perfil) => lp.get(String(perfil)) || `#${perfil}`;

const todas = partidasLadder(lerCsv(readFileSync(arq('ladder/partidas.csv'), 'utf8')), mapas)
  .sort((a, b) => a.data.localeCompare(b.data) || Number(a.id) - Number(b.id));
const corte = Math.floor(todas.length * 0.7);
const ajuste = todas.slice(0, corte), teste = todas.slice(corte);
const civs = forcaDasCivs(ajuste);
const perf = perfis(ajuste, civs, quem);

function prever(p, { civ = false, afin = false, mapa = false } = {}) {
  let x = LN10_400 * p.dif;
  if (civ) { const t = civs[p.tipo] ?? {}; x += (t[p.civA] ?? 0) - (t[p.civB] ?? 0); }
  const ja = quem(p.perfilA), jb = quem(p.perfilB);
  if (afin) x += (perf.afinidade[ja]?.[p.civA] ?? 0) - (perf.afinidade[jb]?.[p.civB] ?? 0);
  if (mapa) x += LN10_400 * ((perf.mapas[ja]?.[p.tipo] ?? 0) - (perf.mapas[jb]?.[p.tipo] ?? 0));
  return sigmoide(x);
}

const modelos = [
  ['Rating da ladder (Elo puro)', {}],
  ['+ civs por tipo de mapa', { civ: true }],
  ['+ afinidade jogador × civ', { civ: true, afin: true }],
  ['+ desvio por tipo de mapa (publicado)', { civ: true, afin: true, mapa: true }]
];
const linhas = modelos.map(([nome, op]) => {
  const l = teste.map((p) => ({ p: prever(p, op), y: p.y }));
  return { nome, perda: perdaLog(l), acerto: l.filter((x) => (x.p > 0.5) === Boolean(x.y)).length / l.length };
});
// sem civs no mesmo patch (mostra o peso do draft): só partidas com civs diferentes
const descricao = `${todas.length.toLocaleString('pt-BR')} partidas 1v1 RM das contas do topo da ladder (${todas[0]?.data} a ${todas.at(-1)?.data}); ` +
  `ajuste nas ${ajuste.length.toLocaleString('pt-BR')} mais antigas, conferência nas ${teste.length.toLocaleString('pt-BR')} mais novas (desde ${teste[0]?.data}).`;
console.log(descricao);
for (const l of linhas) console.log(`  ${l.nome.padEnd(42)} perda ${l.perda.toFixed(4)}  acerto ${(100 * l.acerto).toFixed(1)}%`);
writeFileSync(arq('backtest.json'), JSON.stringify({ descricao, linhas }, null, 1) + '\n');

if (process.argv.includes('--porteira')) {
  const base = linhas[0].perda, pub = linhas.at(-1).perda;
  if (pub > base + 1e-4) { console.error(`PORTEIRA: publicado ${pub.toFixed(4)} pior que o Elo puro ${base.toFixed(4)}`); process.exit(1); }
  console.log('porteira ok');
}
