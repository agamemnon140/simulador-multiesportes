// Bilheteria e notas da crítica de cada filme que aparece em data/oscar/indicacoes.csv (de 1999 em
// diante; as séries do Emmy ficam de fora), tiradas do artigo do filme na Wikipédia em inglês: a bilheteria mundial do quadro de
// informações ("gross") e as notas do Rotten Tomatoes (% de críticas positivas) e do Metacritic
// (0–100) citadas na seção de recepção. 50 artigos por pedido à API.
//
// Grava data/oscar/filmes.csv: pagina, bilheteria_mi (US$ milhões), rt, mc. Artigo sem o dado
// fica com o campo vazio. Os filmes já gravados não são pedidos de novo, exceto os dos dois anos
// mais recentes (ainda em cartaz, notas mudando).
//
// Atenção: é o valor de hoje, não o da época da premiação (a bilheteria de filmes antigos inclui
// o que veio depois do Oscar). O backtest decide se isso entra no modelo.
//
// Uso: node scripts/oscar/filmes.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { extrairDadosFilme } from '../../engine/oscar/filme.mjs';
import { TV } from '../../engine/oscar/dados.mjs';

const arq = (f) => new URL(`../../data/oscar/${f}`, import.meta.url);
const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

const ind = lerCsv(readFileSync(arq('indicacoes.csv'), 'utf8'));
const anoMax = Math.max(...ind.map((r) => +r.ano));
const anoDe = new Map();
// Séries de TV não têm bilheteria.
for (const r of ind) if (r.pagina && +r.ano >= 1999 && !TV.includes(r.categoria)) anoDe.set(r.pagina, Math.max(anoDe.get(r.pagina) ?? 0, +r.ano));

const antigos = existsSync(arq('filmes.csv')) ? lerCsv(readFileSync(arq('filmes.csv'), 'utf8')) : [];
const porPagina = new Map(antigos.map((r) => [r.pagina, r]));
const pedir = [...anoDe.keys()].filter((p) => !porPagina.has(p) || anoDe.get(p) >= anoMax - 1);

async function lote(titulos) {
  const url = 'https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&redirects=1&titles=' +
    encodeURIComponent(titulos.join('|'));
  for (let t = 1; t <= 5; t++) {
    const r = await fetch(url, { headers: CABECALHO });
    if (r.ok) return r.json();
    if (t === 5) throw new Error(`API da Wikipédia: HTTP ${r.status}`);
    await espera(5000 * t);
  }
}

for (let i = 0; i < pedir.length; i += 50) {
  const titulos = pedir.slice(i, i + 50);
  const j = await lote(titulos);
  // título pedido → título final (normalização e redirecionamento)
  const final = new Map(titulos.map((t) => [t, t]));
  for (const n of j.query.normalized ?? []) for (const [k, v] of final) if (v === n.from) final.set(k, n.to);
  for (const n of j.query.redirects ?? []) for (const [k, v] of final) if (v === n.from) final.set(k, n.to);
  const texto = new Map((j.query.pages ?? []).filter((p) => p.revisions).map((p) => [p.title, p.revisions[0].slots.main.content]));
  for (const t of titulos) {
    const d = extrairDadosFilme(texto.get(final.get(t)) ?? '');
    porPagina.set(t, { pagina: t, ...d });
  }
  console.log(`${Math.min(i + 50, pedir.length)}/${pedir.length}`);
  await espera(1000);
}

const linhas = [...porPagina.values()].filter((r) => anoDe.has(r.pagina)).sort((a, b) => a.pagina.localeCompare(b.pagina));
writeFileSync(arq('filmes.csv'), escreverCsv(linhas, ['pagina', 'bilheteria_mi', 'rt', 'mc']));
const tem = (k) => linhas.filter((r) => r[k] !== '' && r[k] != null).length;
console.log(`data/oscar/filmes.csv: ${linhas.length} filmes; bilheteria ${tem('bilheteria_mi')}, RT ${tem('rt')}, Metacritic ${tem('mc')}`);
