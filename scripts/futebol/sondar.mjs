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
const B = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const amostras = {};
for (const q of ['', '?dates=20261209', '?dates=20261201-20261231', '?dates=20261201-20261231&limit=300', '?dates=202612', '?dates=2026', '?dates=20260901-20261231&limit=500']) {
  for (const s of ['uefa.champions', 'eng.1']) {
    const { status, t } = await pegar(`${B}/${s}/scoreboard${q}`);
    let info = t.slice(0, 150);
    try { const j = JSON.parse(t); const ev = j.events || []; info = `eventos=${ev.length} enc=${ev.filter((e) => e.status?.type?.completed).length} de=${ev[0]?.date} a=${ev.at(-1)?.date}`; if (ev.length && !amostras[s]) amostras[s] = [ev[0], j.leagues?.[0]]; } catch {}
    log.push(`ESPN ${s} ${q} ${status} ${info}`);
  }
}
const SLUGS = ['esp.1','ita.1','ger.1','fra.1','por.1','ned.1','bel.1','tur.1','sco.1','gre.1','uefa.europa','uefa.europa.conf','uefa.champions_qual','uefa.europa_qual','uefa.europa.conf_qual',
 'eng.fa','eng.league_cup','esp.copa_del_rey','ita.coppa_italia','ger.dfb_pokal','fra.coupe_de_france','por.taca.portugal','por.liga_cup',
 'ned.cup','ned.knvb_beker','bel.cup','bel.coupe','tur.cup','tur.turkiye_kupasi','sco.tennents','sco.cis','sco.league_cup','gre.cup','gre.greek_cup','fifa.wwc'];
for (const s of SLUGS) {
  const { status, t } = await pegar(`${B}/${s}/scoreboard?dates=20261101-20261231`);
  let info = t.slice(0, 120);
  try { const j = JSON.parse(t); const ev = j.events || []; info = `eventos=${ev.length} enc=${ev.filter((e) => e.status?.type?.completed).length} liga=${j.leagues?.[0]?.name} cal=${(j.leagues?.[0]?.calendar || []).length}`; if (ev.length) amostras[s] = [ev[0]]; } catch {}
  log.push(`ESPN ${s} ${status} ${info}`);
}
writeFileSync(new URL('espn_amostras.json', DIR), JSON.stringify(amostras, null, 1));
{ const { status, t } = await pegar('https://comp.uefa.com/v2/coefficients?coefficientRange=OVERALL&coefficientType=MEN_CLUB&language=EN&page=1&pagesize=500&seasonYear=2027');
  try { const m = JSON.parse(t).data.members; writeFileSync(new URL('uefa_coef.json', DIR), JSON.stringify(m.map((x) => ({ id: x.member.id, nome: x.member.displayName, oficial: x.member.displayOfficialName, pais: x.member.countryCode, pontos: x.overallRanking.totalValue, pos: x.overallRanking.position })))); log.push(`uefa ${status} ${m.length}`); } catch (e) { log.push('uefa ' + e.message); } }
writeFileSync(new URL('log.txt', DIR), log.join('\n') + '\n');
console.log(log.join('\n'));
