// Ingestão do xadrez, só com fontes abertas da Lichess:
//
//   1. Base mensal de transmissões (https://database.lichess.org/broadcast/): os cabeçalhos de
//      todas as partidas transmitidas desde 2023. Vira
//        partidas.csv  partidas entre jogadores de 2400+ (o ajuste do modelo de empate)
//        agenda.csv    partidas por jogador, mês e ritmo, com o último rating do mês
//                      (agenda do ano anterior e variação de rating para o ranking)
//   2. Ratings FIDE atuais nos três ritmos, pelo espelho da lista oficial que a Lichess mantém
//      (/api/fide/player/{id}), para quem passou de 2550 no último ano → jogadores.csv
//   4. Classificação do FIDE Circuit 2026-27 (corrida ao Candidates 2028), pela página da
//      Wikipedia, que reproduz a tabela da FIDE → circuito.csv
//   3. Transmissões de elite em andamento ou com emparelhamento publicado
//      (/api/broadcast/top, .pgn de cada uma) → torneios.json
//
// A lista oficial da FIDE (ratings.fide.com) não respondeu dos servidores do GitHub em
// 16/12/2026; por isso o espelho da Lichess, que importa a mesma lista todo mês.
//
// Uso:
//   node scripts/xadrez/ingerir.mjs            meses que faltam, ratings e torneios (a Action)
//   node scripts/xadrez/ingerir.mjs --desde 2023-01
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createZstdDecompress } from 'node:zlib';
import { createInterface } from 'node:readline';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { RESULTADO, ritmoDoControle, partidasPgn, torneioDaTransmissao, circuitoDoWikitexto } from '../../engine/xadrez/pgn.mjs';

const DIR = new URL('../../data/xadrez/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const UA = { 'User-Agent': 'simulador-multiesportes (github.com/agamemnon140/simulador-multiesportes)' };
const MIN_PARTIDA = 2400, MIN_AGENDA = 2450, MIN_JOGADOR = 2550, ELITE = 2650;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function buscar(url, { json = false, corpo = false } = {}) {
  for (let t = 1; t <= 4; t++) {
    const r = await fetch(url, { headers: { ...UA, ...(json ? { Accept: 'application/json' } : {}) } });
    if (r.ok) return corpo ? r : json ? r.json() : r.text();
    if (r.status === 404) return null;
    // a Lichess pede um minuto de pausa depois de um 429
    await espera(r.status === 429 ? 61000 : 2000 * t);
    if (t === 4) throw new Error(`${url}: HTTP ${r.status}`);
  }
}

const args = process.argv.slice(2);
const iDesde = args.indexOf('--desde');
const ler = (f) => (existsSync(new URL(f, DIR)) ? lerCsv(readFileSync(new URL(f, DIR), 'utf8')) : []);

// ---- 4. FIDE Circuit -----------------------------------------------------------------------
// Primeiro, porque é rápido e independe do resto.
try {
  const wiki = await buscar('https://en.wikipedia.org/w/index.php?title=2026%E2%80%932027_FIDE_Circuit&action=raw');
  const c = wiki && circuitoDoWikitexto(wiki);
  if (!c || c.linhas.length < 20) {
    // TEMPORÁRIO: guarda o trecho da tabela para ajustar o leitor
    const i = (wiki ?? '').search(/Standings as of/i);
    writeFileSync(new URL('circuito_falha.txt', DIR), `${wiki?.length ?? 'sem resposta'}\n${(wiki ?? '').slice(Math.max(0, i - 300), i + 3500)}`);
  }
  if (!c || c.linhas.length < 20) throw new Error(`classificação do Circuit não encontrada (${c?.linhas.length ?? 0} linhas)`);
  writeFileSync(new URL('circuito.csv', DIR), escreverCsv(c.linhas.map((l) => ({ ...l, data: c.data })), ['data', 'posicao', 'nome', 'federacao', 'eventos', 'pontos']));
  console.log(`circuito.csv: ${c.linhas.length} jogadores, ${c.data}; 1º ${c.linhas[0].nome} ${c.linhas[0].pontos}`);
} catch (e) {
  console.error(`Circuit: ${e.message}; circuito.csv mantido`);
}

// ---- 1. base mensal de transmissões --------------------------------------------------------
const COL_PARTIDAS = ['data', 'ritmo', 'brancas', 'pretas', 'elo_brancas', 'elo_pretas', 'resultado'];
const COL_AGENDA = ['mes', 'ritmo', 'id', 'nome', 'jogos', 'elo'];
let partidas = ler('partidas.csv');
let agenda = ler('agenda.csv');
const feitos = new Set(agenda.map((a) => a.mes));
const indice = await buscar('https://database.lichess.org/broadcast/');
const meses = [...new Set([...indice.matchAll(/lichess_db_broadcast_(\d{4}-\d{2})\.pgn\.zst/g)].map((m) => m[1]))].sort();
const desde = iDesde >= 0 ? args[iDesde + 1] : '2023-01';

for (const mes of meses.filter((m) => m >= desde && !feitos.has(m))) {
  const r = await buscar(`https://database.lichess.org/broadcast/lichess_db_broadcast_${mes}.pgn.zst`, { corpo: true });
  const linhas = createInterface({ input: Readable.fromWeb(r.body).pipe(createZstdDecompress()), crlfDelay: Infinity });
  const novas = [], porJogador = new Map();
  let h = {}, total = 0;
  const fechar = () => {
    if (h.White === undefined) return;
    total++;
    const res = RESULTADO[h.Result];
    const ritmo = ritmoDoControle(h.TimeControl, `${h.BroadcastName ?? ''} ${h.Event ?? ''}`);
    const eb = +h.WhiteElo || 0, ep = +h.BlackElo || 0;
    const valida = res !== undefined && ritmo && h.WhiteFideId && h.BlackFideId && h.WhiteFideId !== '0' && h.BlackFideId !== '0' &&
      (!h.Variant || h.Variant === 'Standard') && !/960|freestyle/i.test(`${h.BroadcastName} ${h.Event}`);
    if (valida) {
      if (Math.min(eb, ep) >= MIN_PARTIDA) {
        const data = [h.UTCDate, h.Date].map((d) => (d ?? '').replaceAll('.', '-')).find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) ?? `${mes}-01`;
        novas.push({ data, ritmo, brancas: h.WhiteFideId, pretas: h.BlackFideId, elo_brancas: eb, elo_pretas: ep, resultado: res });
      }
      for (const [id, nome, elo] of [[h.WhiteFideId, h.White, eb], [h.BlackFideId, h.Black, ep]]) {
        const k = `${ritmo}|${id}`;
        const a = porJogador.get(k) ?? { mes, ritmo, id, nome, jogos: 0, elo: 0, data: '' };
        a.jogos++;
        const d = h.UTCDate || h.Date || '';
        if (elo && d >= a.data) { a.elo = elo; a.data = d; }
        porJogador.set(k, a);
      }
    }
    h = {};
  };
  for await (const l of linhas) {
    if (l.startsWith('[Event ')) fechar();
    const m = l.match(/^\[(\w+) "(.*)"\]$/);
    if (m) h[m[1]] = m[2];
  }
  fechar();
  const ag = [...porJogador.values()].filter((a) => a.elo >= MIN_AGENDA);
  partidas.push(...novas);
  agenda.push(...ag);
  console.log(`${mes}: ${total} partidas, ${novas.length} entre ${MIN_PARTIDA}+, ${ag.length} jogadores na agenda`);
}
partidas.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
agenda.sort((a, b) => (a.mes + a.ritmo + a.id < b.mes + b.ritmo + b.id ? -1 : 1));
writeFileSync(new URL('partidas.csv', DIR), escreverCsv(partidas, COL_PARTIDAS));
writeFileSync(new URL('agenda.csv', DIR), escreverCsv(agenda, COL_AGENDA));

// ---- 3. torneios de elite em andamento -----------------------------------------------------
const top = await buscar('https://lichess.org/api/broadcast/top?page=1', { json: true });
const candidatos = [...(top.active ?? []), ...(top.upcoming ?? [])].filter((e) => (e.tour.tier ?? 0) >= 4);
const brutos = [];
for (const e of candidatos) {
  const tr = await buscar(`https://lichess.org/api/broadcast/${e.tour.id}`, { json: true });
  const pgn = await buscar(`https://lichess.org/api/broadcast/${e.tour.id}.pgn`);
  await espera(500);
  if (!tr || !pgn) continue;
  const ps = partidasPgn(pgn);
  const elos = [...new Set(ps.flatMap((h) => [+h.WhiteElo || 0, +h.BlackElo || 0]))].sort((a, b) => b - a).slice(0, 8);
  const media = elos.reduce((s, x) => s + x, 0) / Math.max(1, elos.length);
  console.log(`transmissão ${e.tour.name}: ${ps.length} partidas, média do topo ${Math.round(media)}`);
  if (media >= ELITE || e.tour.tier >= 5) brutos.push({ tr, partidas: ps });
}

// ---- 2. ratings FIDE atuais ----------------------------------------------------------------
const ultimoMes = agenda.at(-1)?.mes ?? '';
const anoAtras = `${+ultimoMes.slice(0, 4) - 1}${ultimoMes.slice(4)}`;
const ids = new Set(agenda.filter((a) => a.mes > anoAtras && +a.elo >= MIN_JOGADOR).map((a) => a.id));
for (const b of brutos) for (const h of b.partidas) { if (h.WhiteFideId) ids.add(h.WhiteFideId); if (h.BlackFideId) ids.add(h.BlackFideId); }
const COL_JOG = ['id', 'nome', 'federacao', 'titulo', 'nascimento', 'classico', 'rapido', 'blitz'];
const antes = new Map(ler('jogadores.csv').map((j) => [j.id, j]));
const jogadores = [];
let falhas = 0;
for (const id of [...ids].sort()) {
  let f = null;
  try { f = await buscar(`https://lichess.org/api/fide/player/${id}`, { json: true }); } catch { falhas++; }
  if (f && (f.standard || f.rapid || f.blitz)) {
    jogadores.push({ id, nome: f.name, federacao: f.federation ?? '', titulo: f.title ?? '', nascimento: f.year ?? '', classico: f.standard ?? '', rapido: f.rapid ?? '', blitz: f.blitz ?? '' });
  } else if (antes.has(id)) jogadores.push(antes.get(id));
  await espera(250);
}
if (!jogadores.length && antes.size) throw new Error('espelho FIDE da Lichess não respondeu; jogadores.csv mantido');
writeFileSync(new URL('jogadores.csv', DIR), escreverCsv(jogadores, COL_JOG));
console.log(`jogadores.csv: ${jogadores.length} jogadores (${falhas} falhas)`);

const porId = new Map(jogadores.map((j) => [j.id, j]));
const COL_R = { classico: 'classico', rapido: 'rapido', blitz: 'blitz' };
const ratings = (id, ritmo) => +porId.get(id)?.[COL_R[ritmo]] || null;
const torneios = brutos.map((b) => torneioDaTransmissao(b.tr, b.partidas, ratings)).filter((t) => t && t.formato && t.ritmo && t.jogadores.length >= 2);
writeFileSync(new URL('torneios.json', DIR), JSON.stringify(torneios) + '\n');
console.log(`torneios.json: ${torneios.map((t) => `${t.nome} (${t.formato}, ${t.ritmo})`).join('; ') || 'nenhum torneio de elite agora'}`);
