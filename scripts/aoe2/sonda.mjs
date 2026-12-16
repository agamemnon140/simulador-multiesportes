// Sonda temporária das fontes de AoE2: grava as respostas cruas em data/aoe2/sonda/ para
// desenhar a ingestão. Roda só na Action (o ambiente de desenvolvimento não alcança as fontes).
import { mkdir, writeFile } from 'node:fs/promises';

const UA = 'SimuladorMultiesportes/0.1';
const LP = 'https://liquipedia.net/ageofempires/api.php?format=json&';
const alvos = [
  // A Liquipedia bloqueou a Action no primeiro pedido (16/12/2026): fora da sonda até haver chave.
  ['companion_partidas', 'https://data.aoe2companion.com/api/matches?profile_ids=9423131&leaderboard_ids=rm_1v1&page=1'],
  ['companion_partidas2', 'https://data.aoe2companion.com/api/matches?profile_ids=9423131&page=2'],
  ['companion_perfil', 'https://data.aoe2companion.com/api/profiles/9423131'],
  ['companion_perfil_hist', 'https://data.aoe2companion.com/api/profiles/9423131?extend=stats,ratings'],
  ['companion_lb_p5', 'https://data.aoe2companion.com/api/leaderboards/rm_1v1?page=5'],
  ['companion_mapas', 'https://data.aoe2companion.com/api/maps'],
  ['aoestats_data', 'https://aoestats.io/data'],
  ['aoestats_dumps2', 'https://aoestats.io/api/db_dumps/']
];

await mkdir('data/aoe2/sonda', { recursive: true });
for (const [nome, url] of alvos) {
  let linha;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' } });
    const t = await r.text();
    linha = `${r.status} ${url}\n${t.slice(0, 400000)}`;
  } catch (e) {
    linha = `ERRO ${url}\n${e}`;
  }
  await writeFile(`data/aoe2/sonda/${nome}.txt`, linha);
  console.log(nome, linha.slice(0, 120).replace(/\n/g, ' '));
  await new Promise((ok) => setTimeout(ok, url.includes('liquipedia') ? 2500 : 500));
}
