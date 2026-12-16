// Ingestão da NFL a partir do nflverse (https://github.com/nflverse/nflverse-data).
//
// Grava duas tabelas enxutas em data/nfl/:
//   jogos.csv  um jogo por linha (1999 em diante): placar, mando, QB titular, linha de Las Vegas
//   qbs.csv    a linha do QB titular de cada lado em cada jogo já disputado, com o que o
//              valor de QB do 538 precisa (passes, jardas, TDs, interceptações, sacks, corridas)
//
// Uso:
//   node scripts/nfl/ingerir.mjs              só a temporada corrente (a Action diária)
//   node scripts/nfl/ingerir.mjs --desde 1999 refaz o histórico inteiro (uma vez)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { franquia } from '../../engine/nfl/times.mjs';

const BASE = 'https://github.com/nflverse/nflverse-data/releases/download';
const DIR = new URL('../../data/nfl/', import.meta.url);
mkdirSync(DIR, { recursive: true });

const COL_JOGOS = ['id', 'temporada', 'tipo', 'semana', 'data', 'fora', 'casa', 'placar_fora', 'placar_casa',
  'neutro', 'descanso_fora', 'descanso_casa', 'qb_fora_id', 'qb_casa_id', 'qb_fora', 'qb_casa', 'linha_vegas'];
const COL_QBS = ['jogo', 'temporada', 'time', 'adversario', 'qb_id', 'qb', 'cmp', 'att', 'yds', 'td', 'int',
  'sacks', 'car', 'rush_yds', 'rush_td'];

async function baixar(url) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await fetch(url);
    if (r.ok) return r.text();
    if (tentativa === 3) throw new Error(`${url}: HTTP ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 2000 * tentativa));
  }
}

const args = process.argv.slice(2);
const iDesde = args.indexOf('--desde');

const jogosBrutos = lerCsv(await baixar(`${BASE}/schedules/games.csv`));
const corrente = Math.max(...jogosBrutos.map((j) => +j.season));
const desde = iDesde >= 0 ? +args[iDesde + 1] : corrente;

const jogos = jogosBrutos.filter((j) => +j.season >= 1999).map((j) => ({
  id: j.game_id,
  temporada: j.season,
  tipo: j.game_type,
  semana: j.week,
  data: j.gameday,
  fora: franquia(j.away_team),
  casa: franquia(j.home_team),
  placar_fora: j.away_score,
  placar_casa: j.home_score,
  neutro: j.location === 'Neutral' ? 1 : 0,
  descanso_fora: j.away_rest,
  descanso_casa: j.home_rest,
  qb_fora_id: j.away_qb_id,
  qb_casa_id: j.home_qb_id,
  qb_fora: j.away_qb_name,
  qb_casa: j.home_qb_name,
  linha_vegas: j.spread_line
}));
writeFileSync(new URL('jogos.csv', DIR), escreverCsv(jogos, COL_JOGOS));

// QBs: mantém as temporadas anteriores a `desde` como estão e refaz as outras.
const arqQbs = new URL('qbs.csv', DIR);
const antigos = existsSync(arqQbs) ? lerCsv(readFileSync(arqQbs, 'utf8')).filter((q) => +q.temporada < desde) : [];
const titulares = new Map();
for (const j of jogos) {
  if (j.placar_casa === '') continue;
  titulares.set(`${j.id}|${j.qb_fora_id}`, { j, time: j.fora, adv: j.casa });
  titulares.set(`${j.id}|${j.qb_casa_id}`, { j, time: j.casa, adv: j.fora });
}
const novos = [];
for (let t = desde; t <= corrente; t++) {
  const stats = lerCsv(await baixar(`${BASE}/stats_player/stats_player_week_${t}.csv`));
  for (const s of stats) {
    const tit = titulares.get(`${s.game_id}|${s.player_id}`);
    if (!tit) continue;
    novos.push({
      jogo: s.game_id, temporada: t, time: tit.time, adversario: tit.adv, qb_id: s.player_id, qb: s.player_display_name,
      cmp: s.completions || 0, att: s.attempts || 0, yds: s.passing_yards || 0, td: s.passing_tds || 0,
      int: s.passing_interceptions || 0, sacks: s.sacks_suffered || 0, car: s.carries || 0,
      rush_yds: s.rushing_yards || 0, rush_td: s.rushing_tds || 0
    });
  }
  console.log(`${t}: ${novos.filter((q) => q.temporada === t).length} linhas de QB titular`);
}
const qbs = [...antigos, ...novos].sort((a, b) => (a.jogo < b.jogo ? -1 : a.jogo > b.jogo ? 1 : 0));
writeFileSync(arqQbs, escreverCsv(qbs, COL_QBS));

const disputados = jogos.filter((j) => j.temporada == corrente && j.placar_casa !== '').length;
console.log(`jogos.csv: ${jogos.length} jogos; ${corrente}: ${disputados} disputados`);
console.log(`qbs.csv: ${qbs.length} linhas`);
