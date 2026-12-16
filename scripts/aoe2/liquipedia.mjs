// Coleta da Liquipedia (wiki de Age of Empires) para a aba de AoE2.
//
// A Liquipedia recusa os servidores do GitHub, então esta coleta roda no computador do
// Henrique (decisão de 16/12/2026) e o resultado vai para o repositório. Ela guarda o texto
// cru (wikitexto) das páginas dos torneios S-Tier e A-Tier e das subpáginas; quem lê e
// interpreta é scripts/aoe2/ingerir.mjs, que roda em qualquer lugar.
//
// Regras da API da Liquipedia respeitadas: um pedido por vez, no mínimo 2,5 s entre pedidos,
// até 50 páginas por pedido, gzip, e só baixa de novo a página cuja revisão mudou.
// O texto é da Liquipedia, sob CC-BY-SA 3.0 (atribuição na aba).
//
// Uso: node scripts/aoe2/liquipedia.mjs (depois: git add data/aoe2/liquipedia && commit && push)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const API = 'https://liquipedia.net/ageofempires/api.php';
const UA = 'SimuladorMultiesportes/0.1';
const PASTA = 'data/aoe2/liquipedia';
const ARQ = `${PASTA}/paginas.json`;
const INTERVALO = 2600;

let ultimo = 0;
async function pedir(params) {
  const espera = ultimo + INTERVALO - Date.now();
  if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
  ultimo = Date.now();
  const url = `${API}?format=json&formatversion=2&${new URLSearchParams(params)}`;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' } });
  if (r.status === 429 || r.status === 403) {
    throw new Error(`Liquipedia recusou (${r.status}). Parando para não piorar o bloqueio.`);
  }
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  const j = await r.json();
  if (j.error) throw new Error(`${j.error.code}: ${j.error.info}`);
  return j;
}

// Lista completa de uma consulta com continuação.
async function listar(params, chave) {
  const out = [];
  let cont = {};
  for (;;) {
    const j = await pedir({ ...params, ...cont });
    out.push(...(j.query?.[chave] ?? []));
    if (!j.continue) return out;
    cont = j.continue;
  }
}

const cache = existsSync(ARQ) ? JSON.parse(await readFile(ARQ, 'utf8')) : { paginas: {} };
await mkdir(PASTA, { recursive: true });
const gravar = () => writeFile(ARQ, JSON.stringify(cache));

// 1. Torneios por tier. Os nomes das categorias variam; guarda quais existem.
const candidatas = [
  'S-Tier_Tournaments', 'A-Tier_Tournaments',
  'Age_of_Empires_II_S-Tier_Tournaments', 'Age_of_Empires_II_A-Tier_Tournaments',
  'Age_of_Empires_II_Tournaments'
];
const torneios = new Map();
cache.categorias = {};
for (const c of candidatas) {
  const membros = await listar({ action: 'query', list: 'categorymembers', cmtitle: `Category:${c}`, cmlimit: 500, cmtype: 'page' }, 'categorymembers');
  cache.categorias[c] = membros.map((m) => m.title);
  console.log(`Categoria ${c}: ${membros.length} páginas`);
  for (const m of membros) torneios.set(m.title, c);
}
await gravar();

// 2. Subpáginas de cada torneio (grupos, playoffs, qualificatórias).
const titulos = new Set(torneios.keys());
const raizes = [...new Set([...torneios.keys()].map((t) => t.split('/')[0]))];
console.log(`${raizes.length} séries de torneios; buscando subpáginas`);
for (const raiz of raizes) {
  const sub = await listar({ action: 'query', list: 'allpages', apprefix: `${raiz}/`, aplimit: 500 }, 'allpages');
  for (const p of sub) titulos.add(p.title);
}
console.log(`${titulos.size} páginas no total`);

// 3. Revisão atual de cada página; baixa o texto só do que mudou.
const lista = [...titulos];
for (let i = 0; i < lista.length; i += 50) {
  const lote = lista.slice(i, i + 50);
  const info = await pedir({ action: 'query', prop: 'info', titles: lote.join('|') });
  const mudou = info.query.pages
    .filter((p) => !p.missing && cache.paginas[p.title]?.revid !== p.lastrevid)
    .map((p) => p.title);
  if (mudou.length) {
    const j = await pedir({ action: 'query', prop: 'revisions', rvprop: 'ids|timestamp|content', rvslots: 'main', titles: mudou.join('|') });
    for (const p of j.query.pages) {
      const rev = p.revisions?.[0];
      if (!rev) continue;
      cache.paginas[p.title] = { revid: rev.revid, quando: rev.timestamp, texto: rev.slots.main.content };
    }
    await gravar();
  }
  console.log(`${Math.min(i + 50, lista.length)}/${lista.length} (${mudou.length} novas ou mudadas)`);
}
cache.coletado = new Date().toISOString();
await gravar();
console.log(`Pronto: ${Object.keys(cache.paginas).length} páginas em ${ARQ}`);
