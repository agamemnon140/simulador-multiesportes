// Calcula a projeção de cada esporte registrado em scripts/esportes.mjs.
//
//   node scripts/projetar.mjs              mostra um resumo de todos
//   node scripts/projetar.mjs nfl          só a NFL
//   node scripts/projetar.mjs --gravar     grava projecao.json, previsoes.jsonl e evolucao.json
//
// A projeção é determinística (semente fixa): com os mesmos dados e o mesmo motor, os
// arquivos não mudam e a Action não grava nada.
import { writeFileSync, readFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { ESPORTES } from './esportes.mjs';

const args = process.argv.slice(2);
const gravar = args.includes('--gravar');
const pedidos = args.filter((a) => !a.startsWith('--'));
const ids = pedidos.length ? pedidos : Object.keys(ESPORTES);

for (const id of ids) {
  const mod = await ESPORTES[id]();
  const t0 = Date.now();
  const { previsoes = [], evolucao, ...projecao } = await mod.projetar();
  console.log(`${id}: temporada ${projecao.temporada}, atualizado ${projecao.atualizado}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (!gravar) continue;

  const dir = new URL(`../data/${id}/`, import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('projecao.json', dir), JSON.stringify(projecao) + '\n');

  // Arquivo de previsões: só acrescenta. Uma linha por jogo e data de dados; a mesma
  // previsão não é gravada duas vezes.
  const arqPrev = new URL('previsoes.jsonl', dir);
  const ja = new Set(existsSync(arqPrev) ? readFileSync(arqPrev, 'utf8').split('\n').filter(Boolean).map((l) => {
    const o = JSON.parse(l);
    return `${o.jogo}|${o.dados_ate}`;
  }) : []);
  const novas = previsoes.filter((p) => !ja.has(`${p.jogo}|${projecao.atualizado}`))
    .map((p) => JSON.stringify({ dados_ate: projecao.atualizado, ...p }));
  if (novas.length) appendFileSync(arqPrev, novas.join('\n') + '\n');

  if (evolucao) {
    const arqEvo = new URL('evolucao.json', dir);
    const evo = existsSync(arqEvo) ? JSON.parse(readFileSync(arqEvo, 'utf8')) : [];
    const i = evo.findIndex((x) => x.data === projecao.atualizado);
    const ponto = { data: projecao.atualizado, valores: evolucao };
    if (i >= 0) evo[i] = ponto; else evo.push(ponto);
    evo.sort((a, b) => (a.data < b.data ? -1 : 1));
    writeFileSync(arqEvo, JSON.stringify(evo) + '\n');
  }
  console.log(`  gravado em data/${id}/ (${novas.length} previsões novas)`);
}
