// TEMPORÁRIO: sonda as fontes a partir da Action (o ambiente de desenvolvimento não alcança).
import { writeFileSync, mkdirSync } from 'node:fs';
const DIR = new URL('../../data/futebol/_sonda/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const log = [];
async function pegar(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (simulador-multiesportes)' } });
    return { status: r.status, t: await r.text() };
  } catch (e) { return { status: 'ERRO ' + e.message, t: '' }; }
}
for (const d of ['E0', 'SP1', 'I1', 'D1', 'F1', 'P1', 'N1', 'B1', 'T1', 'SC0', 'G1']) {
  const { status, t } = await pegar(`https://www.football-data.co.uk/mmz4281/2627/${d}.csv`);
  const l = t.split('\n');
  log.push(`FD ${d} ${status} linhas=${l.length}\n  ${l[0]?.slice(0, 400)}\n  ${l[1]?.slice(0, 300)}\n  ${l.at(-2)?.slice(0, 300)}`);
}
{ const { status, t } = await pegar('https://www.football-data.co.uk/mmz4281/2526/B1.csv'); log.push(`FD 2526 B1 ${status} ${t.split('\n').length}`); }
const SLUGS = ['eng.1','esp.1','ita.1','ger.1','fra.1','por.1','ned.1','bel.1','tur.1','sco.1','gre.1',
 'uefa.champions','uefa.europa','uefa.europa.conf','uefa.champions_qual','uefa.europa_qual','uefa.europa.conf_qual',
 'eng.fa','eng.league_cup','esp.copa_del_rey','ita.coppa_italia','ger.dfb_pokal','fra.coupe_de_france','por.taca.portugal','por.liga_cup',
 'ned.cup','ned.knvb_beker','bel.cup','bel.coupe','tur.cup','tur.turkiye_kupasi','sco.tennents','sco.cis','sco.league_cup','gre.cup','gre.greek_cup',
 'fifa.wwc','fifa.wwcq.ply'];
const amostras = {};
for (const s of SLUGS) {
  const { status, t } = await pegar(`https://site.api.espn.com/apis/site/v2/sports/soccer/${s}/scoreboard?dates=20260701-20270731&limit=1000`);
  let info = '';
  try {
    const j = JSON.parse(t); const ev = j.events || [];
    info = `eventos=${ev.length} encerrados=${ev.filter((e) => e.status?.type?.completed).length} liga=${j.leagues?.[0]?.name} ultimo=${ev.filter((e) => e.status?.type?.completed).at(-1)?.date}`;
    if (ev.length) amostras[s] = [ev[0], ev.find((e) => !e.status?.type?.completed) ?? null];
  } catch { info = t.slice(0, 200); }
  log.push(`ESPN ${s} ${status} ${info}`);
}
writeFileSync(new URL('espn_amostras.json', DIR), JSON.stringify(amostras, null, 1));
{ const { status, t } = await pegar('https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=20230701-20240630&limit=1000');
  let n = 0; try { n = JSON.parse(t).events.length; } catch {} log.push(`ESPN CL 2023-24 ${status} eventos=${n}`); }
for (const [nome, url] of [
  ['uefa_coef', 'https://comp.uefa.com/v2/coefficients?coefficientRange=OVERALL&coefficientType=MEN_CLUB&language=EN&page=1&pagesize=500&seasonYear=2027'],
  ['espn_cl_standings', 'https://site.api.espn.com/apis/v2/sports/soccer/uefa.champions/standings']
]) {
  const { status, t } = await pegar(url);
  log.push(`${nome} ${status} tamanho=${t.length}`);
  writeFileSync(new URL(`${nome}.txt`, DIR), t.slice(0, 400000));
}
writeFileSync(new URL('log.txt', DIR), log.join('\n') + '\n');
console.log(log.join('\n'));
