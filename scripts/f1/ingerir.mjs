// Ingestão da F1 a partir da API Jolpica (https://api.jolpi.ca, sucessora do Ergast).
//
// Grava três tabelas enxutas em data/f1/:
//   corridas.csv    um GP por linha: temporada, rodada, circuito, data, se tem sprint
//   resultados.csv  uma linha por piloto em cada corrida e sprint: grid, chegada, voltas,
//                   situação, tempo total, volta mais rápida
//   quali.csv       uma linha por piloto em cada classificação: tempos do Q1, Q2 e Q3
//
// A Jolpica limita a 4 pedidos por segundo e 500 por hora; o script espera entre pedidos.
//
// Uso:
//   node scripts/f1/ingerir.mjs               temporada corrente e o calendário da seguinte
//   node scripts/f1/ingerir.mjs --desde 2014  refaz o histórico (uma vez, ~250 pedidos)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const BASE = 'https://api.jolpi.ca/ergast/f1';
const DIR = new URL('../../data/f1/', import.meta.url);
mkdirSync(DIR, { recursive: true });

const COL_CORRIDAS = ['id', 'temporada', 'rodada', 'nome', 'circuito', 'circuito_nome', 'local', 'pais', 'data', 'sprint'];
const COL_RESULTADOS = ['corrida', 'sessao', 'piloto', 'codigo', 'nome', 'equipe', 'equipe_nome', 'grid', 'posicao',
  'pos_texto', 'voltas', 'situacao', 'tempo_ms', 'volta_rapida_ms', 'pontos'];
const COL_QUALI = ['corrida', 'piloto', 'equipe', 'posicao', 'q1_ms', 'q2_ms', 'q3_ms'];

const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)', Accept: 'application/json' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function pedir(caminho) {
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    await espera(400);
    const r = await fetch(`${BASE}/${caminho}`, { headers: CABECALHO });
    if (r.ok) return (await r.json()).MRData;
    if (tentativa === 5) throw new Error(`${caminho}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
    await espera(r.status === 429 ? 20000 * tentativa : 3000 * tentativa);
  }
}

// Junta as páginas de um recurso (limite de 100 linhas por pedido) numa lista de corridas.
async function paginado(caminho, chave) {
  const corridas = new Map();
  let offset = 0, total = Infinity;
  while (offset < total) {
    const d = await pedir(`${caminho}.json?limit=100&offset=${offset}`);
    total = +d.total;
    for (const r of d.RaceTable.Races) {
      const ja = corridas.get(r.round);
      if (ja) ja[chave].push(...r[chave]);
      else corridas.set(r.round, r);
    }
    offset += 100;
  }
  return [...corridas.values()];
}

// "1:23.456" → 83456 ms
export function tempoMs(t) {
  if (!t) return '';
  const p = t.split(':');
  const s = p.length === 2 ? +p[0] * 60 + +p[1] : +p[0];
  return Number.isFinite(s) ? Math.round(s * 1000) : '';
}

const idCorrida = (temporada, rodada) => `${temporada}_${String(rodada).padStart(2, '0')}`;

function linhaCorrida(r) {
  return {
    id: idCorrida(r.season, r.round), temporada: r.season, rodada: r.round, nome: r.raceName,
    circuito: r.Circuit.circuitId, circuito_nome: r.Circuit.circuitName, local: r.Circuit.Location.locality,
    pais: r.Circuit.Location.country, data: r.date, sprint: r.Sprint ? 1 : 0
  };
}

function linhasResultado(r, sessao, chave) {
  return r[chave].map((x) => ({
    corrida: idCorrida(r.season, r.round), sessao, piloto: x.Driver.driverId, codigo: x.Driver.code ?? '',
    nome: `${x.Driver.givenName} ${x.Driver.familyName}`, equipe: x.Constructor.constructorId,
    equipe_nome: x.Constructor.name, grid: x.grid, posicao: x.position, pos_texto: x.positionText,
    voltas: x.laps, situacao: x.status, tempo_ms: x.Time?.millis ?? '',
    volta_rapida_ms: tempoMs(x.FastestLap?.Time?.time), pontos: x.points
  }));
}

async function temporada(t) {
  const calendario = (await pedir(`${t}.json?limit=100`)).RaceTable.Races.map(linhaCorrida);
  if (!calendario.length) return null;
  const resultados = [];
  for (const r of await paginado(`${t}/results`, 'Results')) resultados.push(...linhasResultado(r, 'corrida', 'Results'));
  if (calendario.some((c) => c.sprint)) {
    for (const r of await paginado(`${t}/sprint`, 'SprintResults')) resultados.push(...linhasResultado(r, 'sprint', 'SprintResults'));
  }
  const quali = [];
  for (const r of await paginado(`${t}/qualifying`, 'QualifyingResults')) {
    for (const q of r.QualifyingResults) {
      quali.push({
        corrida: idCorrida(r.season, r.round), piloto: q.Driver.driverId, equipe: q.Constructor.constructorId,
        posicao: q.position, q1_ms: tempoMs(q.Q1), q2_ms: tempoMs(q.Q2), q3_ms: tempoMs(q.Q3)
      });
    }
  }
  return { calendario, resultados, quali };
}

const args = process.argv.slice(2);
const iDesde = args.indexOf('--desde');
const corrente = +(await pedir('current.json?limit=1')).RaceTable.season;
const desde = iDesde >= 0 ? +args[iDesde + 1] : corrente;

const ler = (f) => (existsSync(new URL(f, DIR)) ? lerCsv(readFileSync(new URL(f, DIR), 'utf8')) : []);
let corridas = ler('corridas.csv').filter((c) => +c.temporada < desde);
let resultados = ler('resultados.csv').filter((r) => +r.corrida.slice(0, 4) < desde);
let quali = ler('quali.csv').filter((q) => +q.corrida.slice(0, 4) < desde);

// A temporada seguinte entra só com o calendário, quando a Jolpica já o tiver.
for (let t = desde; t <= corrente + 1; t++) {
  const d = await temporada(t);
  if (!d) { console.log(`${t}: sem calendário`); continue; }
  corridas.push(...d.calendario);
  resultados.push(...d.resultados);
  quali.push(...d.quali);
  const feitas = new Set(d.resultados.filter((r) => r.sessao === 'corrida').map((r) => r.corrida)).size;
  console.log(`${t}: ${d.calendario.length} GPs no calendário, ${feitas} com resultado, ${d.quali.length} linhas de quali`);
}

const ordem = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
corridas.sort((a, b) => ordem(a.id, b.id));
resultados.sort((a, b) => ordem(a.corrida, b.corrida) || ordem(a.sessao, b.sessao) || +a.posicao - +b.posicao);
quali.sort((a, b) => ordem(a.corrida, b.corrida) || +a.posicao - +b.posicao);
writeFileSync(new URL('corridas.csv', DIR), escreverCsv(corridas, COL_CORRIDAS));
writeFileSync(new URL('resultados.csv', DIR), escreverCsv(resultados, COL_RESULTADOS));
writeFileSync(new URL('quali.csv', DIR), escreverCsv(quali, COL_QUALI));
console.log(`corridas.csv: ${corridas.length}; resultados.csv: ${resultados.length}; quali.csv: ${quali.length}`);
