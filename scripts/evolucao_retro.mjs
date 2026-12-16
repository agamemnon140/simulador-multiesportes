// Preenche data/<id>/evolucao.json com a projeção de datas passadas da temporada, para o
// gráfico de evolução já nascer com a temporada inteira. Usa `datasDeCorte()` e
// `projetar({ ate, n })` do esporte; não mexe em projecao.json nem em previsoes.jsonl.
//
//   node scripts/evolucao_retro.mjs nfl [n]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { ESPORTES } from './esportes.mjs';

const [id, nTxt] = process.argv.slice(2);
const mod = await ESPORTES[id]();
const n = +(nTxt ?? 4000);
const arq = new URL(`../data/${id}/evolucao.json`, import.meta.url);
const evo = existsSync(arq) ? JSON.parse(readFileSync(arq, 'utf8')) : [];
for (const ate of mod.datasDeCorte()) {
  const p = await mod.projetar({ ate, n });
  if (!p.atualizado || !p.evolucao) continue;
  const i = evo.findIndex((x) => x.data === p.atualizado);
  const ponto = { data: p.atualizado, valores: p.evolucao };
  if (i >= 0) evo[i] = ponto; else evo.push(ponto);
  console.log(`${id}: ${p.atualizado}`);
}
evo.sort((a, b) => (a.data < b.data ? -1 : 1));
writeFileSync(arq, JSON.stringify(evo) + '\n');
