// Tempo de cada volta e pit stops da F1, da API Jolpica, para a simulação volta a volta.
//
//   data/f1/pitstops.csv      corrida, piloto, parada, volta, duracao_ms (2014 em diante)
//   data/f1/voltas/AAAA.csv   corrida, piloto, volta, posicao, tempo_ms
//
// As voltas pesam (cerca de 13 pedidos por GP, e a Jolpica aceita 500 por hora), por isso o
// script é retomável: pula os GPs já gravados e para sozinho em --minutos.
//
// Uso:
//   node scripts/f1/ingerir_voltas.mjs                         GPs da temporada corrente que faltam
//   node scripts/f1/ingerir_voltas.mjs --desde 2023 --minutos 50
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const BASE = 'https://api.jolpi.ca/ergast/f1';
const DIR = new URL('../../data/f1/', import.meta.url);
mkdirSync(new URL('voltas/', DIR), { recursive: true });
const CAB = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)', Accept: 'application/json' };
// "1:23.456" ou "23.456" → ms
function tempoMs(t) {
  if (!t) return '';
  const p = t.split(':');
  const s = p.length === 2 ? +p[0] * 60 + +p[1] : +p[0];
  return Number.isFinite(s) ? Math.round(s * 1000) : '';
}
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const t0 = Date.now();

const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const minutos = +arg('--minutos', 50);
const acabouTempo = () => Date.now() - t0 > minutos * 60000;

async function pedir(caminho) {
  for (let t = 1; t <= 6; t++) {
    await espera(7300); // ~490 pedidos por hora
    const r = await fetch(`${BASE}/${caminho}`, { headers: CAB });
    if (r.ok) return (await r.json()).MRData;
    if (t === 6) throw new Error(`${caminho}: HTTP ${r.status}`);
    await espera(r.status === 429 ? 60000 * t : 5000 * t);
  }
}

async function paginado(caminho, chave) {
  const linhas = [];
  let offset = 0, total = Infinity;
  while (offset < total) {
    const d = await pedir(`${caminho}.json?limit=100&offset=${offset}`);
    total = +d.total;
    for (const r of d.RaceTable.Races) linhas.push(...r[chave]);
    offset += 100;
  }
  return linhas;
}

const corridas = lerCsv(readFileSync(new URL('corridas.csv', DIR), 'utf8'));
const feitas = new Set(lerCsv(readFileSync(new URL('resultados.csv', DIR), 'utf8')).map((r) => r.corrida));
const corrente = Math.max(...corridas.filter((c) => feitas.has(c.id)).map((c) => +c.temporada));
const desde = +arg('--desde', corrente);
const desdePits = Math.min(desde, +arg('--pits-desde', desde));

// pit stops
const arqP = new URL('pitstops.csv', DIR);
const pits = existsSync(arqP) ? lerCsv(readFileSync(arqP, 'utf8')) : [];
const comPits = new Set(pits.map((p) => p.corrida));
for (const c of corridas.filter((c) => +c.temporada >= desdePits && feitas.has(c.id) && !comPits.has(c.id))) {
  if (acabouTempo()) break;
  for (const p of await paginado(`${c.temporada}/${c.rodada}/pitstops`, 'PitStops')) {
    pits.push({ corrida: c.id, piloto: p.driverId, parada: p.stop, volta: p.lap, duracao_ms: tempoMs(p.duration) });
  }
  comPits.add(c.id);
}
pits.sort((a, b) => (a.corrida < b.corrida ? -1 : a.corrida > b.corrida ? 1 : +a.volta - +b.volta || +a.parada - +b.parada));
writeFileSync(arqP, escreverCsv(pits, ['corrida', 'piloto', 'parada', 'volta', 'duracao_ms']));
console.log(`pitstops.csv: ${pits.length} paradas em ${comPits.size} GPs`);

// voltas, por temporada
for (let ano = desde; ano <= corrente && !acabouTempo(); ano++) {
  const arq = new URL(`voltas/${ano}.csv`, DIR);
  const voltas = existsSync(arq) ? lerCsv(readFileSync(arq, 'utf8')) : [];
  const ja = new Set(voltas.map((v) => v.corrida));
  for (const c of corridas.filter((c) => +c.temporada === ano && feitas.has(c.id) && !ja.has(c.id))) {
    if (acabouTempo()) break;
    for (const l of await paginado(`${ano}/${c.rodada}/laps`, 'Laps')) {
      for (const t of l.Timings) voltas.push({ corrida: c.id, piloto: t.driverId, volta: l.number, posicao: t.position, tempo_ms: tempoMs(t.time) });
    }
    ja.add(c.id);
    console.log(`${c.id}: ${voltas.filter((v) => v.corrida === c.id).length} voltas`);
  }
  voltas.sort((a, b) => (a.corrida < b.corrida ? -1 : a.corrida > b.corrida ? 1 : +a.volta - +b.volta || +a.posicao - +b.posicao));
  writeFileSync(arq, escreverCsv(voltas, ['corrida', 'piloto', 'volta', 'posicao', 'tempo_ms']));
  console.log(`voltas/${ano}.csv: ${ja.size} GPs`);
}
