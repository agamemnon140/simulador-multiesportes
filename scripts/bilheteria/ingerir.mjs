// Ingestão da aba Bilheteria: orçamento, estreia, bilheteria mundial, gênero e filmes anteriores da
// série, do quadro de informações de cada artigo na Wikipédia em inglês (que cita Box Office Mojo e
// The Numbers). Texto CC BY-SA 4.0; só os fatos são extraídos.
//
//   node scripts/bilheteria/ingerir.mjs               lista deste ano e do próximo, e filmes em cartaz
//   node scripts/bilheteria/ingerir.mjs --desde 2004  refaz a base inteira (uns 15 min: a API limita)
//   node scripts/bilheteria/ingerir.mjs --reler 2004-01-01  relê os artigos de quem estreou desde a data (campo novo)
//
// Grava data/bilheteria/filmes.csv (uma linha por filme) e acrescenta em data/bilheteria/semanas.csv a
// bilheteria de cada filme recente sempre que ela muda (pagina, data, bilheteria_mi).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { lerFilme } from '../../engine/bilheteria/artigo.mjs';
import { titulosDaLista } from '../../engine/bilheteria/lista.mjs';
import { artigos, redirecionamentos } from './wikipedia.mjs';

const DIR = new URL('../../data/bilheteria/', import.meta.url);
mkdirSync(DIR, { recursive: true });
export const COLUNAS = ['pagina', 'nome', 'estreia', 'distribuidora', 'orcamento_mi', 'bilheteria_mi', 'generos', 'refilmagem', 'anteriores', 'origem', 'casa', 'revisado'];
const ler = (f) => (existsSync(new URL(f, DIR)) ? lerCsv(readFileSync(new URL(f, DIR), 'utf8')) : []);

export const paraLinha = (f, revisado) => ({
  ...f, orcamento_mi: f.orcamento ?? '', bilheteria_mi: f.bilheteria ?? '', generos: f.generos.join('|'), anteriores: f.anteriores.join('|'), origem: f.origem.join('|'), revisado
});

// Vandalismo: filme que já estreou e tem bilheteria não volta a ter estreia no futuro. Vale a linha que estava na base.
export const estreiaImpossivel = (antiga, nova, hoje) => !!antiga?.bilheteria_mi && !!antiga.estreia && antiga.estreia <= hoje && nova.estreia > hoje;

async function principal() {
  const hoje = new Date().toISOString().slice(0, 10);
  const ano = +hoje.slice(0, 4);
  const i = process.argv.indexOf('--desde');
  const desde = i > 0 ? +process.argv[i + 1] : ano;
  const base = new Map(ler('filmes.csv').map((r) => [r.pagina, r]));
  const antes = base.size;

  const anos = [];
  for (let a = desde; a <= ano + 1; a++) anos.push(`List of American films of ${a}`);
  const listas = await artigos(anos);
  if (listas.size < anos.length) throw new Error('faltou uma lista anual de filmes na Wikipédia');
  const pedir = new Set();
  for (const [nome, l] of listas) {
    const t = titulosDaLista(l.texto);
    if (t.length < 40) throw new Error(`${nome}: só ${t.length} filmes; a página mudou de formato?`);
    t.forEach((x) => pedir.add(x));
  }
  // Na rodada normal, filme que estreou há mais de 150 dias não muda mais: fica como está na base. E entra o do
  // fim do ano passado ainda em cartaz, que não está nas listas pedidas.
  const corte = new Date(Date.parse(hoje) - 150 * 864e5).toISOString().slice(0, 10);
  if (i < 0) for (const x of pedir) if (base.get(x)?.estreia && base.get(x).estreia < corte) pedir.delete(x);
  // Os que a lista anual não traz, e os filmes anteriores que só a revisão à mão liga.
  for (const r of ler('manual.csv')) for (const x of [r.pagina, ...r.anteriores.split('|')]) if (x && (x === r.pagina || !base.has(x))) pedir.add(x);
  const k = process.argv.indexOf('--reler');
  const relerDesde = k > 0 ? process.argv[k + 1] : corte;
  for (const r of base.values()) if (r.estreia >= relerDesde) pedir.add(r.pagina);

  // Artigos dos filmes; depois, os anteriores da série que a base ainda não tem (duas gerações).
  const apelido = new Map();
  let grupo = [...pedir];
  for (let volta = 0; volta < 3 && grupo.length; volta++) {
    const lidos = await artigos(grupo, { resumo: true, aviso: (a, b) => { if (a % 500 === 0 || a === b) console.log(`${a}/${b}`); } });
    const novos = [];
    for (const [t, a] of lidos) {
      const f = lerFilme(a.titulo, a.texto);
      if (t !== a.titulo) apelido.set(t, a.titulo);
      if (!f) continue;
      if (i > 0 || !base.has(a.titulo)) novos.push(f); // os anteriores de quem já estava na base já foram buscados
      const linha = paraLinha(f, a.revisado);
      if (estreiaImpossivel(base.get(a.titulo), linha, hoje)) { console.log(`${a.titulo}: estreia ${linha.estreia} ignorada (vandalismo?)`); continue; }
      base.set(a.titulo, linha);
    }
    grupo = [...new Set(novos.flatMap((f) => f.anteriores))].filter((x) => !base.has(x) && !apelido.has(x));
  }
  // Redirecionamentos (artigo renomeado) viram o título final.
  for (const r of base.values()) r.anteriores = [...new Set(r.anteriores.split('|').filter(Boolean).map((x) => apelido.get(x) ?? x))].filter((x) => base.has(x) && x !== r.pagina).join('|');
  // Artigo que mudou de nome: os outros arquivos seguem o nome novo. visitas.csv guarda o antigo em renomeados.csv.
  const mudou = [...apelido].filter(([de]) => base.has(de));
  if (mudou.length) {
    const para = new Map(mudou);
    for (const f of ['palpites.csv', 'draft.csv', 'manual.csv', 'curva.csv', 'semanas.csv', 'origens.csv', 'visitas.csv']) {
      const l = ler(f);
      if (!l.some((r) => para.has(r.pagina))) continue;
      const novos = new Set(l.map((r) => r.pagina));
      const sem = f === 'visitas.csv' ? l.filter((r) => !(para.has(r.pagina) && novos.has(para.get(r.pagina)))) : l;
      writeFileSync(new URL(f, DIR), escreverCsv(sem.map((r) => ({ ...r, pagina: para.get(r.pagina) ?? r.pagina })), Object.keys(l[0])));
    }
    writeFileSync(new URL('renomeados.csv', DIR), escreverCsv([...ler('renomeados.csv'), ...mudou.map(([de, p]) => ({ de, para: p }))], ['de', 'para']));
    console.log(`mudaram de nome: ${mudou.map(([a, b]) => `${a} → ${b}`).join('; ')}`);
  }
  for (const [de] of apelido) base.delete(de);
  // Obra de origem pelo título final do artigo: as visitas são contadas por título.
  const obras = (r) => (r.origem ?? '').split('|').filter(Boolean);
  const finalDe = await redirecionamentos([...new Set([...base.values()].filter((r) => r.estreia >= relerDesde).flatMap(obras))]);
  for (const r of base.values()) r.origem = [...new Set(obras(r).map((x) => finalDe.get(x) ?? x))].join('|');
  if (base.size < antes * 0.95) throw new Error(`a base encolheu de ${antes} para ${base.size}`);

  const linhas = [...base.values()].sort((a, b) => (a.estreia || '9').localeCompare(b.estreia || '9') || a.pagina.localeCompare(b.pagina));
  writeFileSync(new URL('filmes.csv', DIR), escreverCsv(linhas, COLUNAS));

  const semanas = ler('semanas.csv');
  const ultimo = new Map(semanas.map((s) => [s.pagina, s]));
  for (const r of linhas) {
    if (!r.bilheteria_mi || r.estreia < corte || r.estreia > hoje) continue;
    if (+(ultimo.get(r.pagina)?.bilheteria_mi ?? 0) !== +r.bilheteria_mi) semanas.push({ pagina: r.pagina, data: hoje, bilheteria_mi: r.bilheteria_mi });
  }
  writeFileSync(new URL('semanas.csv', DIR), escreverCsv(semanas, ['pagina', 'data', 'bilheteria_mi']));
  console.log(`data/bilheteria/filmes.csv: ${linhas.length} filmes, ${linhas.filter((r) => r.bilheteria_mi && r.orcamento_mi).length} com orçamento e bilheteria`);
}

if (import.meta.url === `file://${process.argv[1]}`) await principal();
