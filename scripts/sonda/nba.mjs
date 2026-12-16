// Sonda: quais fontes da NBA respondem de dentro de uma Action (16/12/2026).
const H = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com', Accept: 'application/json, text/plain, */*' };
const alvos = [
  'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json',
  'https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json',
  'https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0022600300.json',
  'https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0022500300.json',
  'https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0022300300.json',
  'https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0021900300.json',
  'https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0021500300.json',
  'https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_0022600300.json',
  'https://stats.nba.com/stats/leaguegamelog?Counter=0&Direction=ASC&LeagueID=00&PlayerOrTeam=P&Season=2025-26&SeasonType=Regular%20Season&Sorter=DATE',
  'https://official.nba.com/nba-injury-report-2026-27-season/',
  'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-15_05PM.pdf',
  'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-14_05PM.pdf',
  'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
  'https://www.basketball-reference.com/leagues/NBA_2026_games.html',
  'https://github.com/shufinskiy/nba_data',
  'https://raw.githubusercontent.com/shufinskiy/nba_data/main/list_data.txt'
];
for (const u of alvos) {
  const t0 = Date.now();
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(u, { headers: H, signal: ctl.signal }); clearTimeout(tm);
    const b = await r.text();
    console.log(`${r.status} ${b.length}B ${Date.now() - t0}ms ${u}\n   ${b.slice(0, 300).replace(/\s+/g, ' ')}`);
    if (u.includes('injury-report')) console.log('   PDFs:', [...new Set(b.match(/Injury-Report_[0-9_-]+(AM|PM)\.pdf/g) || [])].slice(-6).join(' '));
    if (u.includes('list_data')) console.log('   ' + b.slice(0, 3000).replace(/\n/g, ' | '));
  } catch (e) { console.log(`ERRO ${e.name} ${Date.now() - t0}ms ${u}`); }
}
