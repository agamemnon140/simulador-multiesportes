// Sonda 2: formato da ESPN para a NBA (placar por data, box score por jogo, lesões).
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const j = async (u) => { const r = await fetch(u); console.log(r.status, u); return r.json(); };
const sb = await j(`${B}/scoreboard?dates=20261214&limit=100`);
const ev = sb.events[0];
console.log('EVENTO', JSON.stringify({ id: ev.id, date: ev.date, season: ev.season, status: ev.status?.type, comp: ev.competitions[0].competitors.map((c) => ({ homeAway: c.homeAway, abbr: c.team.abbreviation, id: c.team.id, score: c.score })), neutral: ev.competitions[0].neutralSite }));
const s = await j(`${B}/summary?event=${ev.id}`);
console.log('CHAVES', Object.keys(s).join(','));
const p = s.boxscore.players[0];
console.log('TIME', p.team.abbreviation, 'STAT0', JSON.stringify({ names: p.statistics[0].names, keys: p.statistics[0].keys, labels: p.statistics[0].labels }));
console.log('ATLETA', JSON.stringify(p.statistics[0].athletes[0]).slice(0, 900));
console.log('DNP', JSON.stringify(p.statistics[0].athletes.find((a) => a.didNotPlay) ?? null).slice(0, 600));
console.log('INJ-SUMMARY', JSON.stringify(s.injuries ?? null).slice(0, 800));
const inj = await j(`${B}/injuries`);
console.log('INJ', JSON.stringify(inj).slice(0, 1500));
const velho = await j(`${B}/scoreboard?dates=20050115&limit=100`);
console.log('2005', velho.events.length, JSON.stringify(velho.events[0]?.competitions[0].competitors.map((c) => [c.team.abbreviation, c.score])));
const s2 = await j(`${B}/summary?event=${velho.events[0].id}`);
console.log('2005BOX', JSON.stringify(s2.boxscore.players?.[0]?.statistics?.[0]?.keys), s2.boxscore.players?.[0]?.statistics?.[0]?.athletes?.length);
const s3sb = await j(`${B}/scoreboard?dates=20190115&limit=100`);
const s3 = await j(`${B}/summary?event=${s3sb.events[0].id}`);
console.log('2019BOX', JSON.stringify(s3.boxscore.players?.[0]?.statistics?.[0]?.keys), JSON.stringify(s3.boxscore.players?.[0]?.statistics?.[0]?.athletes?.[0]?.stats));
const t0 = Date.now(); let ok = 0;
for (let i = 0; i < 30; i++) { const r = await fetch(`${B}/scoreboard?dates=202611${String(1 + i).padStart(2, '0')}`); if (r.ok) ok++; }
console.log('RITMO', ok, 'de 30 em', Date.now() - t0, 'ms');
