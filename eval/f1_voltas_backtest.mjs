// Backtest da corrida volta a volta (o modelo publicado) contra a corrida de uma tacada, nos GPs
// de 2023 a 2026 (os anos com voltas na base). Mesmas notas, mesma quali; muda só como a
// corrida é sorteada.
//
// Atenção: os parâmetros das pistas (ultrapassagens, safety car, desgaste) foram medidos nesses
// mesmos anos, então o volta a volta joga com alguma vantagem aqui.
//
//   node eval/f1_voltas_backtest.mjs
import { readFileSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { PADRAO } from '../engine/f1/modelo.mjs';
import { avaliar } from './f1_backtest.mjs';
import { paradaLentaPorEquipe } from '../engine/f1/pistas_voltas.mjs';

const ler = (f) => lerCsv(readFileSync(new URL(`../data/f1/${f}`, import.meta.url), 'utf8'));
const pistasVoltas = Object.fromEntries(ler('pistas_voltas.csv').map((l) => [l.circuito, Object.fromEntries(Object.entries(l).map(([k, v]) => [k, ['circuito', 'estrategias', 'compostos'].includes(k) ? v : +v]))]));
const lentas = paradaLentaPorEquipe(ler('pitstops.csv'), ler('resultados.csv').filter((r) => r.sessao === 'corrida'));
const N = +(process.argv.find((a) => a.startsWith('--n='))?.slice(4) ?? 1000);

const preparar = (estado, ev) => { estado.pistasVoltas = pistasVoltas; estado.paradaLenta = lentas(ev.temporada); };
const linhas = [
  ['uma tacada', avaliar({ ...PADRAO, motorVoltas: false }, { de: 2023, n: N })],
  ...JSON.parse(process.argv.find((a) => a.startsWith('--variantes='))?.slice(12) ?? '[{}]').map((v) =>
    [`volta a volta (publicado) ${JSON.stringify(v)}`, avaliar({ ...PADRAO, motorVoltas: true, ...v }, { de: 2023, n: N, preparar })])
];
if (process.argv.includes('--porteira') && linhas[1][1].logV > linhas[0][1].logV) {
  console.error('Porteira aberta: volta a volta pior que a corrida de uma tacada no vencedor');
  process.exitCode = 1;
}
console.log(`F1 2023–2026, ${linhas[0][1].gps} GPs, ${N} simulações por GP`);
for (const [nome, r] of linhas) console.log(nome.padEnd(48), r.logV.toFixed(4), r.brPod.toFixed(4), r.brPts.toFixed(4));
