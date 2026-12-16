// Sonda temporária: as jogadas da ESPN trazem substituições completas?
import { writeFileSync } from 'node:fs';
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const out = [];
const log = (...a) => { out.push(a.join(' ')); console.log(...a); };
for (const id of ['401910077', '400899380', '401585183']) {
  const r = await fetch(`${B}/summary?event=${id}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  log('==', id, r.status);
  if (!r.ok) continue;
  const s = await r.json();
  writeFileSync(`data/nba/tmp_${id}.json`, JSON.stringify({ plays: s.plays, boxscore: s.boxscore, header: s.header }));
  log('chaves', Object.keys(s).join(','));
  const plays = s.plays ?? [];
  log('jogadas', plays.length);
  if (plays[0]) log('campos', Object.keys(plays[0]).join(','), JSON.stringify(plays[0]).slice(0, 600));
  const subs = plays.filter((p) => /enters the game/i.test(p.text ?? '') || /substitution/i.test(p.type?.text ?? ''));
  log('substituicoes', subs.length);
  for (const p of subs.slice(0, 3)) log(JSON.stringify(p).slice(0, 700));
  const tipos = {};
  for (const p of plays) tipos[p.type?.text] = (tipos[p.type?.text] ?? 0) + 1;
  log('tipos', JSON.stringify(tipos).slice(0, 1500));
  const bs = s.boxscore?.players ?? [];
  for (const t of bs) {
    const at = t.statistics?.[0]?.athletes ?? [];
    log('time', t.team?.abbreviation, 'atletas', at.length, 'titulares', at.filter((a) => a.starter).length, JSON.stringify(at[0]?.athlete?.id));
  }
  const pp = plays.filter((p) => p.participants?.length);
  log('com participantes', pp.length, JSON.stringify(pp[0]?.participants ?? null).slice(0, 300));
}
writeFileSync('data/nba/sonda_jogadas.txt', out.join('\n') + '\n');
