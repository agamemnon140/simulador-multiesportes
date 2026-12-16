// Ingestão da ATP.
//
// Fontes:
//   TennisMyLife (https://stats.tennismylife.org/tennis-match-database): base de partidas no
//     formato do Jeff Sackmann, com ids da ATP, atualizada durante a temporada. O espelho no
//     GitHub (Tennismylife/TML-Database) parou em janeiro de 2026 e serve de reserva para os
//     anos fechados. Uso pessoal e não comercial; a base bruta não é redistribuída aqui.
//   ESPN (site.api.espn.com): ranking da semana e chaves publicadas dos próximos torneios.
//
// Grava em data/atp/:
//   partidas.csv  partidas de simples do nível ATP (Slams, Masters, 500, 250, Finals, Copa Davis,
//                 United Cup) a partir do ano seguinte ao da base do Elo, enxutas
//   ranking.csv   ranking da ESPN (posição, nome, pontos)
//   chaves.json   chaves publicadas de torneios que ainda não acabaram
//   cache/        anos completos baixados (fora do git); só `--historico` e o backtest usam
//
// Uso:
//   node scripts/atp/ingerir.mjs               temporada corrente, ranking e chaves (a Action)
//   node scripts/atp/ingerir.mjs --historico   só baixa 1968 em diante para data/atp/cache/ (backtest e base)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { enxugar, COLUNAS_PARTIDAS, chaveDeNome } from '../../engine/atp/dados.mjs';

const SITE = 'https://stats.tennismylife.org/data/';
const ESPELHO = 'https://raw.githubusercontent.com/Tennismylife/TML-Database/master/';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/';
const DIR = new URL('../../data/atp/', import.meta.url);
const CACHE = new URL('cache/', DIR);
mkdirSync(CACHE, { recursive: true });

import { ANO_BASE } from './constantes.mjs';

async function baixar(url, { tentativas = 3, json = false } = {}) {
  for (let t = 1; t <= tentativas; t++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'simulador-multiesportes' } });
      if (r.ok) return json ? r.json() : r.text();
      if (r.status === 404) return null;
      if (t === tentativas) throw new Error(`${url}: HTTP ${r.status}`);
    } catch (e) {
      if (t === tentativas) throw e;
    }
    await new Promise((ok) => setTimeout(ok, 1500 * t));
  }
}

// Um ano da base: o site primeiro, o espelho do GitHub só para anos fechados.
export async function baixarAno(ano, { fechado }) {
  const arq = new URL(`${ano}.csv`, CACHE);
  if (fechado && existsSync(arq)) return readFileSync(arq, 'utf8');
  let texto = null;
  try { texto = await baixar(`${SITE}${ano}.csv`); } catch (e) { console.warn(`site TML ${ano}: ${e.message}`); }
  if (!texto && fechado) texto = await baixar(`${ESPELHO}${ano}.csv`);
  if (!texto) throw new Error(`sem dados de ${ano}`);
  if (!texto.startsWith('tourney_id')) throw new Error(`${ano}: formato inesperado`);
  writeFileSync(arq, texto);
  return texto;
}

const args = process.argv.slice(2);
const hoje = new Date();
const anoCorrente = hoje.getUTCFullYear();

if (args.includes('--historico')) {
  for (let ano = 1968; ano <= ANO_BASE; ano++) {
    await baixarAno(ano, { fechado: ano <= ANO_BASE });
    process.stdout.write(`${ano} `);
  }
  console.log('\nhistórico em data/atp/cache/');
  process.exit(0);
}

// 1. Partidas desde o ano seguinte à base, mais os torneios em andamento.
const linhas = [];
for (let ano = ANO_BASE + 1; ano <= anoCorrente; ano++) {
  const texto = await baixarAno(ano, { fechado: ano <= ANO_BASE });
  linhas.push(...lerCsv(texto));
}
let andamento = null;
try { andamento = await baixar(`${SITE}ongoing_tourneys.csv`); } catch (e) { console.warn(`torneios em andamento: ${e.message}`); }
if (andamento?.startsWith('tourney_id')) linhas.push(...lerCsv(andamento));
const vistas = new Set();
const partidas = linhas.map(enxugar).filter((p) => {
  if (!p || vistas.has(p.id)) return false;
  vistas.add(p.id);
  return true;
}).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.ordem - b.ordem));
writeFileSync(new URL('partidas.csv', DIR), escreverCsv(partidas, COLUNAS_PARTIDAS));
console.log(`partidas.csv: ${partidas.length} partidas desde ${ANO_BASE + 1}, última em ${partidas.at(-1)?.data}`);

// 2. Ranking da ESPN.
try {
  const r = await baixar(`${ESPN}rankings`, { json: true });
  const rk = r.rankings.find((x) => x.type === 'atp') ?? r.rankings[0];
  const lista = rk.ranks.map((x) => ({ posicao: x.current, nome: x.athlete.displayName, pontos: x.points, espn_id: x.athlete.id, chave: chaveDeNome(x.athlete.displayName) }));
  writeFileSync(new URL('ranking.csv', DIR), escreverCsv(lista, ['posicao', 'nome', 'pontos', 'espn_id', 'chave']));
  writeFileSync(new URL('ranking_data.txt', DIR), (rk.update ?? '').slice(0, 10) + '\n');
  console.log(`ranking.csv: ${lista.length} jogadores (${rk.update})`);
} catch (e) { console.warn(`ranking da ESPN: ${e.message}`); }

// 3. Chaves publicadas: torneios da ESPN nos próximos 21 dias que ainda não acabaram.
try {
  const eventos = new Map();
  for (let d = 0; d <= 21; d++) {
    const dia = new Date(hoje.getTime() + d * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
    const r = await baixar(`${ESPN}scoreboard?dates=${dia}`, { json: true });
    for (const e of r?.events ?? []) {
      if (e.status?.type?.completed) continue;
      const g = (e.groupings ?? []).find((x) => x.grouping?.slug === 'mens-singles' || x.grouping?.displayName === "Men's Singles");
      if (!g) continue;
      const atual = eventos.get(e.id);
      const jogos = g.competitions.map((c) => ({
        id: c.id, data: c.date, rodada: c.round?.displayName, estado: c.status?.type?.name,
        lados: c.competitors.map((k) => ({ ordem: k.order, nome: k.athlete?.displayName ?? null, chave: k.athlete ? chaveDeNome(k.athlete.displayName) : null,
          seed: k.curatedRank?.current ?? null, venceu: k.winner === true }))
      }));
      const porId = new Map([...(atual?.jogos ?? []), ...jogos].map((j) => [j.id, j]));
      eventos.set(e.id, { id: e.id, nome: e.name, inicio: e.date?.slice(0, 10), fim: e.endDate?.slice(0, 10), local: e.venue?.displayName ?? null, major: !!e.major, jogos: [...porId.values()] });
    }
  }
  writeFileSync(new URL('chaves.json', DIR), JSON.stringify([...eventos.values()], null, 1) + '\n');
  console.log(`chaves.json: ${eventos.size} torneio(s) com chave`);
} catch (e) { console.warn(`chaves da ESPN: ${e.message}`); }
