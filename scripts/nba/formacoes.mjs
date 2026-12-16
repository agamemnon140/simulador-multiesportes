// Trechos de formação (quem estava em quadra e o placar de cada trecho) de cada jogo da NBA,
// a partir das jogadas da ESPN. Grava data/nba/trechos/<temporada>.csv.gz, comprimido porque
// são umas 40 mil linhas por temporada.
//
//   node scripts/nba/formacoes.mjs             temporada corrente (na Action, depois da ingestão)
//   node scripts/nba/formacoes.mjs --desde 2016   refaz o que falta desde 2016 (uns 15 minutos)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { trechosDoJogo } from '../../engine/nba/trechos.mjs';

const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const DIR = new URL('../../data/nba/', import.meta.url);
mkdirSync(new URL('trechos/', DIR), { recursive: true });
const PARALELO = 8;
const COL = ['jogo', 'casa', 'fora', 'seg', 'pc', 'pf'];

async function json(url) {
  for (let t = 1; t <= 4; t++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    await new Promise((ok) => setTimeout(ok, 1000 * t));
  }
  return null;
}

export function lerTrechos(temporada) {
  const arq = new URL(`trechos/${temporada}.csv.gz`, DIR);
  if (!existsSync(arq)) return [];
  return lerCsv(gunzipSync(readFileSync(arq)).toString('utf8'));
}

const i = process.argv.indexOf('--desde');
const jogos = lerCsv(readFileSync(new URL('jogos.csv', DIR), 'utf8')).filter((j) => j.placar_casa !== '');
const corrente = Math.max(...jogos.map((j) => +j.temporada));
const de = i > 0 ? +process.argv[i + 1] : corrente;

for (let s = de; s <= corrente; s++) {
  const arq = new URL(`trechos/${s}.csv.gz`, DIR);
  const ja = lerTrechos(s);
  const tem = new Set(ja.map((l) => l.jogo));
  const faltam = jogos.filter((j) => +j.temporada === s && !tem.has(j.id)).map((j) => j.id);
  const novas = [];
  let falhas = 0;
  for (let k = 0; k < faltam.length; k += PARALELO) {
    const lote = await Promise.all(faltam.slice(k, k + PARALELO).map(async (id) => {
      const t = trechosDoJogo(await json(`${B}/summary?event=${id}`));
      if (!t) { falhas++; return []; }
      return t.map((x) => ({ jogo: id, casa: x.casa.join('.'), fora: x.fora.join('.'), seg: x.seg, pc: x.pc, pf: x.pf }));
    }));
    novas.push(...lote.flat());
  }
  const todas = [...ja, ...novas];
  if (novas.length) writeFileSync(arq, gzipSync(escreverCsv(todas, COL), { level: 9 }));
  console.log(`${s}: ${faltam.length} jogos novos (${falhas} sem jogadas), ${todas.length} trechos`);
}
