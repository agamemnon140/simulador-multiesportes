// Visitas ao artigo de cada filme na Wikipédia em inglês antes da estreia (API pública de visualizações
// da Wikimedia, desde julho de 2015): o termômetro de interesse do modelo. Para cada filme, a média diária
// de pessoas nas 4 semanas que terminam 360, 270, 180, 120, 90, 60, 30, 14, 7 e 1 dias antes da estreia, e
// nas 4 semanas até ontem (coluna `hoje`, para os que ainda vão estrear).
//
// Mede também a fama da obra de origem (jogo, livro, brinquedo): visitas por dia ao artigo dela nos 90 dias que
// terminam 180 dias antes da estreia do filme, antes de a campanha inflar o número (ou até ontem, se ainda não
// chegou lá). Grava data/bilheteria/origens.csv.
//
// Grava data/bilheteria/visitas.csv. Filme que já estreou não é pedido de novo; --tudo refaz.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { ANTECEDENCIAS, aplicarManual } from '../../engine/bilheteria/modelo.mjs';

const arq = (f) => new URL(`../../data/bilheteria/${f}`, import.meta.url);
const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dia = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const INICIO = '2015-07-01';
const hoje = new Date().toISOString().slice(0, 10);
const ontem = dia(hoje, -1);
const tudo = process.argv.includes('--tudo');

const antigas = new Map((existsSync(arq('visitas.csv')) ? lerCsv(readFileSync(arq('visitas.csv'), 'utf8')) : []).map((r) => [r.pagina, r]));
const tabela = (f) => (existsSync(arq(f)) ? lerCsv(readFileSync(arq(f), 'utf8')) : []);
const todos = aplicarManual(tabela('filmes.csv'), tabela('manual.csv'));
// Nomes antigos do artigo: as visitas de antes da mudança ficaram neles.
const antigos = new Map();
for (const a of tabela('renomeados.csv')) antigos.set(a.para, [...(antigos.get(a.para) ?? []), a.de]);
// `revisado` vazio é filme sem artigo (manual.csv): não há visitas a pedir.
const filmes = todos.filter((f) => f.revisado &&
  f.estreia > '2015-09-01' && (f.bilheteria_mi || f.estreia > dia(hoje, -30)) && (tudo || !antigas.has(f.pagina) || f.estreia >= dia(hoje, -3) || antigas.get(f.pagina).hoje !== ''));

async function diarias(pagina, de, ate) {
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(pagina.replace(/ /g, '_'))}/daily/${de.replace(/-/g, '')}/${ate.replace(/-/g, '')}`;
  for (let t = 1; t <= 5; t++) {
    const r = await fetch(url, { headers: CABECALHO });
    if (r.status === 404) return new Map();
    if (r.ok) return new Map((await r.json()).items.map((x) => [`${x.timestamp.slice(0, 4)}-${x.timestamp.slice(4, 6)}-${x.timestamp.slice(6, 8)}`, x.views]));
    await espera((+r.headers.get('retry-after') || 5 * t) * 1000);
  }
  throw new Error(`visitas de ${pagina}: a API recusou`);
}

let feitos = 0;
async function um(f) {
  const de = [dia(f.estreia, -390), INICIO].sort()[1];
  const ate = [f.estreia, ontem].sort()[0];
  const linha = { pagina: f.pagina };
  const v = new Map();
  if (de < ate) for (const p of [f.pagina, ...(antigos.get(f.pagina) ?? [])]) for (const [d, n] of await diarias(p, de, ate)) v.set(d, (v.get(d) ?? 0) + n);
  const media = (fim) => {
    let s = 0;
    for (let i = 0; i < 28; i++) s += v.get(dia(fim, -i)) ?? 0;
    return +(s / 28).toFixed(1);
  };
  for (const a of ANTECEDENCIAS) {
    const fim = dia(f.estreia, -a);
    linha[`d${a}`] = fim <= ontem && dia(fim, -28) >= INICIO ? media(fim) : '';
  }
  linha.hoje = f.estreia > ontem ? media(ontem) : '';
  antigas.set(f.pagina, linha);
  if (++feitos % 200 === 0) console.log(`${feitos}/${filmes.length}`);
}

const fila = [...filmes];
await Promise.all(Array.from({ length: 4 }, async () => { while (fila.length) await um(fila.shift()); }));
const linhas = [...antigas.values()].sort((a, b) => a.pagina.localeCompare(b.pagina));
writeFileSync(arq('visitas.csv'), escreverCsv(linhas, ['pagina', ...ANTECEDENCIAS.map((a) => `d${a}`), 'hoje']));
console.log(`data/bilheteria/visitas.csv: ${linhas.length} filmes, ${feitos} pedidos agora`);

// ---- obra de origem ----
const COL_ORIGENS = ['pagina', 'origem', 'fim', 'visitas'];
const chave = (r) => `${r.pagina}|${r.origem}`;
const medidas = new Map((existsSync(arq('origens.csv')) ? lerCsv(readFileSync(arq('origens.csv'), 'utf8')) : []).map((r) => [chave(r), r]));
const pares = todos.filter((f) => f.estreia && (f.bilheteria_mi || f.estreia > dia(hoje, -30)))
  .flatMap((f) => (f.origem ?? '').split('|').filter(Boolean).map((origem) => ({ pagina: f.pagina, origem, fim: [dia(f.estreia, -180), ontem].sort()[0] })))
  .filter((p) => dia(p.fim, -89) >= INICIO);
const validos = new Set(pares.map(chave));
for (const k of medidas.keys()) if (!validos.has(k)) medidas.delete(k);
const pedir = pares.filter((p) => tudo || medidas.get(chave(p))?.fim !== p.fim);
const filaObras = [...pedir];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (filaObras.length) {
    const p = filaObras.shift();
    const v = await diarias(p.origem, dia(p.fim, -89), p.fim);
    medidas.set(chave(p), { ...p, visitas: +([...v.values()].reduce((s, x) => s + x, 0) / 90).toFixed(1) });
  }
}));
writeFileSync(arq('origens.csv'), escreverCsv([...medidas.values()].sort((a, b) => chave(a).localeCompare(chave(b))), COL_ORIGENS));
console.log(`data/bilheteria/origens.csv: ${medidas.size} obras de origem, ${pedir.length} pedidos agora`);
