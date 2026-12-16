// Ingestão da ladder 1v1 Random Map de AoE2 pela API pública do aoe2companion
// (https://data.aoe2companion.com/api), que espelha a ladder oficial da Relic e liga cada
// conta ao nome do jogador na Liquipedia (socialLiquipedia) e às contas secundárias
// (linkedProfiles). Grava em data/aoe2/ladder/:
//
//   ranking.csv    top 1.000 da ladder hoje
//   contas.csv     conta → jogador da Liquipedia (contas principais e secundárias dos pros)
//   historico.csv  rating semanal de cada conta acompanhada (último rating da semana e jogos)
//   partidas.csv   partidas 1v1 RM recentes das contas acompanhadas, com mapa, civs e ratings
//                  (força das civs por mapa no alto nível e ritmo de jogo de cada conta)
//
// A ladder do DE não tem temporada (season -1): o rating é contínuo.
//
// Uso: node scripts/aoe2/ladder.mjs [--topo 200] [--dias 400] [--perfis 80] [--paginas 12]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const API = 'https://data.aoe2companion.com/api';
const UA = { 'User-Agent': 'SimuladorMultiesportes/0.1', Accept: 'application/json' };
const DIR = new URL('../../data/aoe2/ladder/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
const TOPO = arg('--topo', 200);
const PAGINAS = arg('--paginas', 12); // até 20 partidas por página, por conta
const DIAS = arg('--dias', 400);
const PERFIS = arg('--perfis', TOPO); // perfis (histórico de rating) baixados a cada rodada
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

let pedidos = 0;
async function buscar(caminho) {
  for (let t = 1; t <= 4; t++) {
    await espera(250);
    pedidos++;
    const r = await fetch(API + caminho, { headers: UA });
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    await espera(r.status === 429 ? 30000 : 2000 * t);
    if (t === 4) throw new Error(`${caminho}: HTTP ${r.status}`);
  }
}
const ler = (f) => (existsSync(new URL(f, DIR)) ? lerCsv(readFileSync(new URL(f, DIR), 'utf8')) : []);
const gravar = (f, linhas, cols) => writeFileSync(new URL(f, DIR), escreverCsv(linhas, cols));

// Semana ISO simplificada: a segunda-feira da semana, AAAA-MM-DD.
function segunda(iso) {
  const d = new Date(iso);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// ---- 1. Ranking ----------------------------------------------------------------------------
const ranking = [];
for (let p = 1; p <= 10; p++) {
  const j = await buscar(`/leaderboards/rm_1v1?page=${p}`);
  if (!j?.players?.length) break;
  if (j.players.some((x) => x.season !== -1)) console.warn('Aviso: a ladder passou a ter temporada');
  for (const x of j.players) {
    ranking.push({
      posicao: x.rank, perfil: x.profileId, nome: x.name, rating: x.rating, maximo: x.maxRating,
      jogos: x.games, vitorias: x.wins, ultima: x.lastMatchTime?.slice(0, 10) ?? '', pais: x.country ?? ''
    });
  }
}
if (ranking.length < 500) throw new Error(`ranking curto demais (${ranking.length})`);
gravar('ranking.csv', ranking, ['posicao', 'perfil', 'nome', 'rating', 'maximo', 'jogos', 'vitorias', 'ultima', 'pais']);
console.log(`ranking.csv: ${ranking.length} contas; 1º ${ranking[0].nome} ${ranking[0].rating}`);

// ---- 2. Perfis: ligação com a Liquipedia e histórico de rating ------------------------------
const contasAntigas = ler('contas.csv');
const acompanhar = new Set([
  ...ranking.slice(0, TOPO).map((r) => String(r.perfil)),
  ...contasAntigas.map((c) => c.perfil)
]);
const contas = new Map(contasAntigas.map((c) => [c.perfil, c]));
const historico = new Map(ler('historico.csv').map((h) => [`${h.perfil}|${h.semana}`, h]));
let comLiquipedia = 0;
const comPerfil = new Set(ranking.slice(0, PERFIS).map((r) => String(r.perfil)));
for (const perfil of acompanhar) {
  if (!comPerfil.has(String(perfil)) && contas.has(String(perfil))) continue;
  const j = await buscar(`/profiles/${perfil}?extend=ratings`);
  if (!j) continue;
  const lp = j.socialLiquipedia ?? '';
  if (lp) comLiquipedia++;
  contas.set(String(perfil), { perfil, nome: j.name, liquipedia: lp, principal: perfil, pais: j.country ?? '' });
  for (const s of j.linkedProfiles ?? []) {
    const id = String(s.profileId);
    if (!contas.has(id) || !contas.get(id).liquipedia) {
      contas.set(id, { perfil: id, nome: s.name, liquipedia: s.socialLiquipedia ?? lp, principal: perfil, pais: s.country ?? '' });
    }
  }
  const rm = (j.ratings ?? []).find((r) => r.leaderboardId === 'rm_1v1');
  // A lista vem do mais novo para o mais velho: o primeiro de cada semana é o último rating dela.
  const semanas = new Map();
  for (const r of rm?.ratings ?? []) {
    const s = segunda(r.date);
    const h = semanas.get(s);
    if (h) h.jogos++;
    else semanas.set(s, { perfil, semana: s, rating: r.rating, jogos: 1 });
  }
  for (const h of semanas.values()) historico.set(`${perfil}|${h.semana}`, h);
}
const contasLista = [...contas.values()].sort((a, b) => Number(a.perfil) - Number(b.perfil));
gravar('contas.csv', contasLista, ['perfil', 'nome', 'liquipedia', 'principal', 'pais']);
const histLista = [...historico.values()].sort((a, b) => Number(a.perfil) - Number(b.perfil) || a.semana.localeCompare(b.semana));
gravar('historico.csv', histLista, ['perfil', 'semana', 'rating', 'jogos']);
console.log(`contas.csv: ${contasLista.length} contas (${comLiquipedia} acompanhadas com Liquipedia); historico.csv: ${histLista.length} semanas`);

// ---- 3. Partidas recentes das contas acompanhadas ------------------------------------------
const limite = new Date(Date.now() - DIAS * 864e5).toISOString();
const partidas = new Map(ler('partidas.csv').filter((p) => p.data >= limite.slice(0, 10)).map((p) => [p.id, p]));
const ultimaConhecida = new Map();
for (const p of partidas.values()) {
  for (const id of [p.perfilA, p.perfilB]) if (!ultimaConhecida.has(id) || ultimaConhecida.get(id) < p.data) ultimaConhecida.set(id, p.data);
}
// Partidas só das contas do topo de hoje (as secundárias e as que caíram do topo ficam só com o
// perfil); quem já tem partidas guardadas baixa só as novas.
const comPartidas = ranking.slice(0, TOPO).map((r) => String(r.perfil));
for (const perfil of comPartidas) {
  const ate = ultimaConhecida.get(String(perfil)) ?? limite.slice(0, 10);
  for (let pag = 1; pag <= PAGINAS; pag++) {
    const j = await buscar(`/matches?profile_ids=${perfil}&leaderboard_ids=rm_1v1&page=${pag}`);
    const lista = j?.matches ?? [];
    let parar = lista.length === 0;
    for (const m of lista) {
      const data = (m.started ?? '').slice(0, 10);
      if (data < ate) { parar = true; continue; }
      const [a, b] = (m.teams ?? []).map((t) => t.players?.[0]);
      if (!a || !b || m.teams.length !== 2 || a.won == null || a.won === b.won) continue;
      partidas.set(String(m.matchId), {
        id: m.matchId, data, patch: m.patch ?? '', mapa: m.map ?? '',
        perfilA: a.profileId, civA: a.civ ?? '', ratingA: a.rating ?? '',
        perfilB: b.profileId, civB: b.civ ?? '', ratingB: b.rating ?? '',
        venceA: a.won ? 1 : 0
      });
    }
    if (parar) break;
  }
}
const partLista = [...partidas.values()].sort((a, b) => a.data.localeCompare(b.data) || Number(a.id) - Number(b.id));
gravar('partidas.csv', partLista, ['id', 'data', 'patch', 'mapa', 'perfilA', 'civA', 'ratingA', 'perfilB', 'civB', 'ratingB', 'venceA']);
console.log(`partidas.csv: ${partLista.length} partidas desde ${limite.slice(0, 10)}; ${pedidos} pedidos`);
