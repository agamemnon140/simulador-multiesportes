// Ingestão do Oscar e dos prêmios que o antecedem (Globo de Ouro, Critics Choice, SAG/Actor
// Awards, DGA, PGA, WGA e BAFTA), a partir das páginas de cada categoria na Wikipédia em
// inglês (texto CC BY-SA 4.0; só os fatos são extraídos: quem foi indicado, em que ano, e quem
// venceu). Uma página por prêmio e categoria, com a tabela de todos os anos (scripts/oscar/paginas.mjs).
//
// Grava data/oscar/indicacoes.csv: uma linha por indicação desde os filmes de 1990, com
//   premio, categoria, sub (drama/comedia no Globo; o festival), ano (dos filmes), filme, pessoa,
//   venceu (1/0) e pagina (o artigo do filme, para scripts/oscar/filmes.mjs).
// Além dos prêmios da temporada, os grupos de críticos dos EUA (NYFCC, LAFCA, NBR, NSFC) e os
// festivais (Cannes, Veneza, Berlim e o prêmio do público de Toronto).
// O calendário da temporada (data/oscar/calendario.csv) é mantido à mão, com a fonte no arquivo.
//
// Uso: node scripts/oscar/ingerir.mjs        (~135 páginas, um pedido por segundo)
//      OSCAR_CACHE=/tmp/wiki node scripts/oscar/ingerir.mjs   guarda e reaproveita as páginas baixadas
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { escreverCsv } from '../../engine/csv.mjs';
import { lerTabelasDePremio, soTabelaPrincipal } from '../../engine/oscar/wikitabela.mjs';
import { chaveFilme, chavePessoa, PESSOAIS } from '../../engine/oscar/dados.mjs';
import { PAGINAS } from './paginas.mjs';

const DIR = new URL('../../data/oscar/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const DESDE = 1990;

const CACHE = process.env.OSCAR_CACHE;
async function wikitexto(titulo) {
  const noCache = CACHE && `${CACHE}/${titulo.replace(/[\/ ]/g, '_')}.txt`;
  if (noCache && existsSync(noCache)) return readFileSync(noCache, 'utf8');
  const txt = await baixar(titulo);
  if (noCache) { mkdirSync(CACHE, { recursive: true }); writeFileSync(noCache, txt); }
  await espera(1000);
  return txt;
}

async function baixar(titulo) {
  let t = titulo;
  for (let salto = 0; salto < 4; salto++) {
    const url = 'https://en.wikipedia.org/w/index.php?action=raw&title=' + encodeURIComponent(t.replace(/ /g, '_'));
    let r;
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      r = await fetch(url, { headers: CABECALHO });
      if (r.ok) break;
      if (tentativa === 4) throw new Error(`${t}: HTTP ${r.status}`);
      await espera(5000 * tentativa); // 429: a Wikipédia pede calma
    }
    const txt = await r.text();
    const m = txt.match(/^#REDIRECT\s*\[\[([^\]#]+)/i);
    if (!m) return txt;
    t = m[1]; // página renomeada (ex.: SAG Awards → Actor Awards)
  }
  throw new Error(`${titulo}: redirecionamentos demais`);
}

const ATE = new Date().getFullYear() + 1; // "2046" é título de filme, não ano
const linhas = [];
const vistos = new Set();
for (const [premio, categoria, titulo, sub = '', opcoes = ''] of PAGINAS) {
  // Opções (separadas por espaço): so_vencedor, sem_secao=Texto (tira as linhas sob um subtítulo
  // com esse texto, quando o ano tem subtítulos), desloc=N (soma N ao ano da página, para pôr no
  // ano da temporada de prêmios), min=N (mínimo de anos lidos, para categorias criadas depois de 1990).
  const op = Object.fromEntries(opcoes.split(/\s+/).filter(Boolean).map((o) => [o.split('=')[0], o.split('=')[1] ?? true]));
  const modo = op.so_vencedor ? 'so_vencedor' : '';
  const desloc = op.desloc ? +op.desloc : 0;
  let lidas = lerTabelasDePremio(await wikitexto(titulo)).map((x) => ({ ...x, ano: x.ano + desloc })).filter((x) => x.ano >= DESDE && x.ano <= ATE);
  if (!modo) lidas = soTabelaPrincipal(lidas); // nas de só vencedor, toda linha é vencedora
  if (op.sem_secao) lidas = lidas.filter((x) => !x.secao.includes(op.sem_secao));
  const anos = new Set(lidas.map((x) => x.ano));
  // Página que mudou de formato não passa: ao menos 25 anos (ou o mínimo da página).
  const minimo = op.min ? +op.min : modo === 'so_vencedor' ? 20 : 25;
  if (anos.size < minimo) throw new Error(`${titulo}: só ${anos.size} anos lidos desde ${DESDE}; a página mudou de formato?`);
  for (const x of lidas) {
    const chave = PESSOAIS.has(categoria) ? chavePessoa(x.pessoa) : chaveFilme(x.filme);
    if (!chave) continue;
    if (modo === 'so_vencedor') x.venceu = true;
    const id = `${premio}|${categoria}|${sub}|${x.ano}|${chave}`;
    if (vistos.has(id)) { // linha repetida (nota de idioma, empate em outra tabela): fica o "venceu"
      if (x.venceu) linhas.find((l) => l.id === id).venceu = 1;
      continue;
    }
    vistos.add(id);
    linhas.push({ id, premio, categoria, sub, ano: x.ano, filme: x.filme, pessoa: x.pessoa, pagina: x.pagina, venceu: x.venceu ? 1 : 0 });
  }
  console.log(`${premio.padEnd(6)} ${categoria.padEnd(17)} ${lidas.length} indicações, ${anos.size} anos`);
}

linhas.sort((a, b) => a.ano - b.ano || a.premio.localeCompare(b.premio) || a.categoria.localeCompare(b.categoria) || b.venceu - a.venceu || a.id.localeCompare(b.id));
writeFileSync(new URL('indicacoes.csv', DIR), escreverCsv(linhas, ['premio', 'categoria', 'sub', 'ano', 'filme', 'pessoa', 'venceu', 'pagina']));
console.log(`data/oscar/indicacoes.csv: ${linhas.length} linhas`);
