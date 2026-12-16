// Sonda temporária das fontes de AoE2: grava as respostas cruas em data/aoe2/sonda/ para
// desenhar a ingestão. Roda só na Action (o ambiente de desenvolvimento não alcança as fontes).
import { mkdir, writeFile } from 'node:fs/promises';

const UA = 'SimuladorMultiesportes/0.1';
const LP = 'https://liquipedia.net/ageofempires/api.php?format=json&';
const alvos = [
  ['lp_site', LP + 'action=query&meta=siteinfo'],
  ['lp_cat_s', LP + 'action=query&list=categorymembers&cmtitle=Category:S-Tier_Tournaments&cmlimit=500'],
  ['lp_cat_aoe2_s', LP + 'action=query&list=categorymembers&cmtitle=Category:Age_of_Empires_II_S-Tier_Tournaments&cmlimit=500'],
  ['lp_cats', LP + 'action=query&list=allcategories&acprefix=S-Tier&aclimit=100'],
  ['lp_busca_wololo', LP + 'action=query&list=search&srsearch=Red%20Bull%20Wololo&srlimit=50'],
  ['lp_s_tier', LP + 'action=query&prop=revisions&rvprop=content&rvslots=main&titles=S-Tier_Tournaments'],
  ['lp_portal', LP + 'action=query&prop=revisions&rvprop=content&rvslots=main&titles=Age_of_Empires_II/S-Tier_Tournaments'],
  ['lp_londinium', LP + 'action=query&prop=revisions&rvprop=content&rvslots=main&titles=Red_Bull_Wololo/Londinium'],
  ['lp_warlords', LP + 'action=query&list=search&srsearch=Warlords&srlimit=50'],
  ['lp_ttl', LP + 'action=query&list=search&srsearch=Titans%20League&srlimit=50'],
  ['lp_jogador', LP + 'action=query&prop=revisions&rvprop=content&rvslots=main&titles=Hera'],
  ['aoeelo_torneios', 'https://aoe-elo.com/api/v1/tournaments'],
  ['aoeelo_jogadores', 'https://aoe-elo.com/api/v1/players'],
  ['aoeelo_sets', 'https://aoe-elo.com/api/v1/sets'],
  ['companion_lb', 'https://data.aoe2companion.com/api/leaderboards/rm_1v1?page=1'],
  ['companion_lbs', 'https://data.aoe2companion.com/api/leaderboards'],
  ['relic_lb', 'https://aoe-api.worldsedgelink.com/community/leaderboard/getLeaderBoard2?title=age2&leaderboard_id=3&start=1&count=100&sortBy=1'],
  ['aoestats_dumps', 'https://aoestats.io/api/db_dumps'],
  ['aoestats_home', 'https://aoestats.io/']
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
