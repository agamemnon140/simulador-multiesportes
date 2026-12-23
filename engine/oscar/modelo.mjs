// Modelo do Oscar a partir dos prêmios que o antecedem.
//
// A ideia é a do modelo de Oscar de Nate Silver no FiveThirtyEight (2009–2013): cada prêmio
// antecedente vale o quanto ele acertou o Oscar no passado. Aqui o peso não é dado à mão: sai de
// uma regressão ajustada aos anos anteriores, com só o que já se sabe no momento da previsão.
//
// Duas etapas, as duas com ridge (penalidade L2), porque com ~25 anos por categoria um prêmio que
// quase sempre acerta (o DGA) explodiria o coeficiente:
//   1. Indicação (antes de sair a lista do Oscar): logística sobre o "grupo" de candidatos, quem
//      foi indicado a ao menos um prêmio já anunciado. Quem fica fora do grupo e entra no Oscar
//      ("surpresa") é sorteado pela distribuição histórica de quantos foram assim por ano.
//   2. Vitória: logit condicional entre os indicados (a chance de cada um é exp(βx) / Σ exp(βx)).
//
// Eventos: cada prêmio tem dois momentos, "ind" (indicações) e "venc" (vencedor). O modelo de um
// momento da temporada usa só os eventos já acontecidos e é reajustado com esses mesmos eventos em
// todos os anos de treino, então a chance de dezembro é honesta para dezembro.
import { CATEGORIAS, TECNICAS, TV, PESSOAIS, alvoDe, chaveDe, chaveFilme } from './dados.mjs';

export const PREMIOS = ['globo', 'cca', 'sag', 'dga', 'pga', 'wga', 'bafta'];
// Sindicatos das categorias técnicas: fotógrafos (ASC), montadores (ACE Eddie), diretores de arte
// (ADG), figurinistas (CDG), maquiadores (MUAHS), mixadores (CAS) e editores de som (MPSE Golden
// Reel), efeitos visuais (VES) e animação (Annie).
export const SINDICATOS = ['asc', 'ace', 'adg', 'cdg', 'muahs', 'cas', 'mpse', 'ves', 'annie'];
const ehTecnica = new Set(TECNICAS);
const ehTV = new Set(TV);
const ehPrincipal = new Set(CATEGORIAS); // só as 8 principais do cinema usam críticos, festivais e Toronto
// Grupos de críticos dos EUA (só o vencedor) e festivais: entram como contagem e marcas, não um
// coeficiente por grupo (são poucos anos para tantos coeficientes).
export const CRITICOS = ['nyfcc', 'lafca', 'nbr', 'nsfc'];
export const EXTRAS = [...CRITICOS, 'festival', 'tiff'];
const catCritico = (g, cat) => (cat.startsWith('roteiro') && g !== 'nbr' ? 'roteiro' : cat);
const catFestival = (cat) => (PESSOAIS.has(cat) && (cat === 'ator' || cat === 'atriz') ? cat : PESSOAIS.has(cat) ? null : 'filme');

// Que prêmio (e de que categoria dele) antecipa cada categoria do Oscar. O DGA entra no de filme
// (diretor e filme andam juntos); o Globo tem um roteiro só, para original e adaptado.
export const PRECURSORES = {
  filme: [['globo', 'filme'], ['cca', 'filme'], ['sag', 'filme'], ['pga', 'filme'], ['dga', 'direcao'], ['bafta', 'filme']],
  direcao: [['globo', 'direcao'], ['cca', 'direcao'], ['dga', 'direcao'], ['bafta', 'direcao']],
  ator: [['globo', 'ator'], ['cca', 'ator'], ['sag', 'ator'], ['bafta', 'ator']],
  atriz: [['globo', 'atriz'], ['cca', 'atriz'], ['sag', 'atriz'], ['bafta', 'atriz']],
  ator_coadj: [['globo', 'ator_coadj'], ['cca', 'ator_coadj'], ['sag', 'ator_coadj'], ['bafta', 'ator_coadj']],
  atriz_coadj: [['globo', 'atriz_coadj'], ['cca', 'atriz_coadj'], ['sag', 'atriz_coadj'], ['bafta', 'atriz_coadj']],
  roteiro_original: [['globo', 'roteiro'], ['cca', 'roteiro_original'], ['wga', 'roteiro_original'], ['bafta', 'roteiro_original']],
  roteiro_adaptado: [['globo', 'roteiro'], ['cca', 'roteiro_adaptado'], ['wga', 'roteiro_adaptado'], ['bafta', 'roteiro_adaptado']],
  fotografia: [['asc', 'fotografia'], ['cca', 'fotografia'], ['bafta', 'fotografia']],
  montagem: [['ace', 'montagem'], ['cca', 'montagem'], ['bafta', 'montagem']],
  direcao_arte: [['adg', 'direcao_arte'], ['cca', 'direcao_arte'], ['bafta', 'direcao_arte']],
  figurino: [['cdg', 'figurino'], ['cca', 'figurino'], ['bafta', 'figurino']],
  maquiagem: [['muahs', 'maquiagem'], ['cca', 'maquiagem'], ['bafta', 'maquiagem']],
  som: [['cas', 'som'], ['mpse', 'som'], ['cca', 'som'], ['bafta', 'som']],
  efeitos: [['ves', 'efeitos'], ['cca', 'efeitos'], ['bafta', 'efeitos']],
  trilha: [['globo', 'trilha'], ['cca', 'trilha'], ['bafta', 'trilha']],
  cancao: [['globo', 'cancao'], ['cca', 'cancao']],
  animacao: [['annie', 'animacao'], ['pga', 'animacao'], ['globo', 'animacao'], ['cca', 'animacao'], ['bafta', 'animacao']],
  internacional: [['globo', 'internacional'], ['cca', 'internacional'], ['bafta', 'internacional']],
  documentario: [['pga', 'documentario'], ['dga', 'documentario'], ['bafta', 'documentario']],
  // Emmy: Globo de Ouro, Critics Choice, SAG e, nas séries, PGA e WGA de TV (todos antes do Emmy).
  serie_drama: [['globo', 'serie_drama'], ['cca', 'serie_drama'], ['sag', 'serie_drama'], ['pga', 'serie_drama'], ['wga', 'serie_drama']],
  serie_comedia: [['globo', 'serie_comedia'], ['cca', 'serie_comedia'], ['sag', 'serie_comedia'], ['pga', 'serie_comedia'], ['wga', 'serie_comedia']],
  serie_limitada: [['globo', 'serie_limitada'], ['cca', 'serie_limitada'], ['pga', 'serie_limitada']],
  ator_drama: [['globo', 'ator_drama'], ['cca', 'ator_drama'], ['sag', 'ator_drama']],
  atriz_drama: [['globo', 'atriz_drama'], ['cca', 'atriz_drama'], ['sag', 'atriz_drama']],
  ator_comedia: [['globo', 'ator_comedia'], ['cca', 'ator_comedia'], ['sag', 'ator_comedia']],
  atriz_comedia: [['globo', 'atriz_comedia'], ['cca', 'atriz_comedia'], ['sag', 'atriz_comedia']],
  ator_limitada: [['globo', 'ator_limitada'], ['cca', 'ator_limitada'], ['sag', 'ator_limitada']],
  atriz_limitada: [['globo', 'atriz_limitada'], ['cca', 'atriz_limitada'], ['sag', 'atriz_limitada']]
};

// Quantos indicados por categoria. Melhor filme: 5 até 2008, de 5 a 10 (pelo voto) de 2011 a 2020
// e 10 desde 2021; para o ano projetado vale o número do ano anterior. Nas técnicas também vale o
// número do ano (efeitos e maquiagem tinham 3, animação 3 em alguns anos, canção de 2 a 5).
export function vagas(categoria, ano, base) {
  if (ehTecnica.has(categoria) || ehTV.has(categoria)) return base?.[alvoDe(categoria)]?.[categoria]?.[ano]?.size || 5;
  if (categoria !== 'filme') return 5;
  const osc = base?.oscar?.filme?.[ano];
  if (osc?.size) return osc.size;
  return ano >= 2021 ? 10 : ano >= 2009 ? 10 : 5;
}

export const PADRAO = { desde: 2000, lambdaInd: 1, lambdaVenc: 1 };
// No Emmy o sinal dos prêmios anteriores é fraco e a penalidade maior ganha no backtest (λ 3).
export const PADRAO_EMMY = { ...PADRAO, lambdaInd: 3, lambdaVenc: 3 };
// Dados do artigo de cada filme que entram no modelo (decidido no backtest): 'filmes:nota'
// (Metacritic) e 'filmes:bilheteria'. Ficam na lista de eventos como os prêmios.
export const EXTRAS_FILME = ['filmes:nota', 'filmes:bilheteria'];

// Críticos, festivais, nota e bilheteria ajudam em dezembro, quando só se sabe quem foi indicado ao
// Globo e ao Critics Choice; quando chegam os vencedores deles e as indicações dos sindicatos e do
// BAFTA, passam a atrapalhar (o backtest piora) e saem do modelo. O prêmio do público de Toronto
// fica em todos os momentos. Esta é a regra que a projeção, o "e se" e o backtest usam.
const DE_JANEIRO = ['globo:venc', 'cca:venc', 'sag:ind', 'dga:ind', 'pga:ind', 'wga:ind', 'bafta:ind', 'oscar:ind'];
const SO_DEZEMBRO = new Set([...CRITICOS.map((g) => `${g}:venc`), 'festival:venc', 'filmes:nota', 'filmes:bilheteria']);
export function eventosDoModelo(eventos) {
  return eventos.some((e) => DE_JANEIRO.includes(e)) ? eventos.filter((e) => !SO_DEZEMBRO.has(e)) : eventos;
}

// Índice: base[premio][categoria][ano] = Map(chave → { filme, pessoa, venceu }).
// O roteiro do Globo entra nas duas categorias de roteiro.
export function prepararBase(linhas, filmes = []) {
  const base = { filmes: new Map(filmes.map((f) => [f.pagina, f])) };
  for (const r of linhas) {
    const cat = r.categoria;
    const ano = +r.ano;
    const reg = { filme: r.filme, pessoa: r.pessoa, pagina: r.pagina ?? '', sub: r.sub ?? '', venceu: r.venceu === '1' || r.venceu === 1 || r.venceu === true };
    const chave = cat === 'roteiro' ? chaveFilme(r.filme) : chaveDe(cat, r);
    if (!chave) continue;
    const m = (((base[r.premio] ??= {})[cat] ??= {})[ano] ??= new Map());
    const ant = m.get(chave);
    if (ant) { ant.venceu ||= reg.venceu; ant.pagina ||= reg.pagina; } else m.set(chave, reg);
  }
  return base;
}

// Os eventos que já existem para `ano` nos dados: "premio:ind" se há indicados, "premio:venc" se há
// vencedor. É assim que a projeção sabe em que ponto da temporada está.
export function eventosNosDados(base, ano) {
  const ev = [];
  for (const p of ['oscar', 'emmy', ...PREMIOS, ...SINDICATOS, ...EXTRAS]) {
    // Nos prêmios com cinema e TV, o momento é o das categorias principais de cinema: as outras saem no
    // mesmo dia ou, quando saem antes (PGA de documentário, WGA de TV), esperam por elas.
    const vale = (cat) => (p === 'emmy' || SINDICATOS.includes(p) || EXTRAS.includes(p) ? true : ehPrincipal.has(cat) || cat === 'roteiro');
    const cats = Object.entries(base[p] ?? {}).filter(([cat]) => vale(cat)).map(([, porAno]) => porAno[ano]).filter(Boolean);
    if (!cats.length) continue;
    if (EXTRAS.includes(p)) { ev.push(`${p}:venc`); continue; }
    ev.push(`${p}:ind`);
    if (p !== 'oscar' && p !== 'emmy' && cats.some((m) => [...m.values()].some((r) => r.venceu))) ev.push(`${p}:venc`);
  }
  return ev;
}

// Nomes das características de uma categoria, dado o que já aconteceu.
export function nomesCaracteristicas(categoria, eventos) {
  const tem = new Set(eventos);
  const nomes = [];
  for (const [p] of PRECURSORES[categoria]) {
    if (tem.has(`${p}:ind`)) nomes.push(`${p}_ind`);
    if (tem.has(`${p}:venc`)) nomes.push(`${p}_venc`);
  }
  const tecnica = ehTecnica.has(categoria);
  const tv = ehTV.has(categoria);
  const alvo = alvoDe(categoria);
  const principal = ehPrincipal.has(categoria);
  if (principal && CRITICOS.some((g) => tem.has(`${g}:venc`))) nomes.push('criticos');
  if (principal && tem.has('festival:venc') && catFestival(categoria)) nomes.push('festival');
  if (principal && tem.has('tiff:venc')) nomes.push('tiff');
  if (!tv && tem.has('filmes:nota')) nomes.push('nota');
  if (!tv && tem.has('filmes:bilheteria')) nomes.push('bilheteria');
  // No Emmy, o do ano anterior na mesma categoria (as séries e os atores se repetem de um ano para o outro).
  if (tv) nomes.push('emmy_ind_anterior', 'emmy_anterior');
  // O "tamanho" do filme nos prêmios já anunciados: quantas indicações ele soma em todas as
  // categorias (dividido por 10). Separa o filme do ano de quem tem uma indicação só. Depois da
  // lista do Oscar, quem faz esse papel é o resto da lista do filme no Oscar (abaixo).
  if (!tem.has(`${alvo}:ind`) && PREMIOS.some((p) => tem.has(`${p}:ind`))) nomes.push('filme_total');
  // Depois das indicações do Oscar: o resto da lista do filme (o "tamanho" dele na cerimônia).
  if (tv && tem.has('emmy:ind')) {
    // Depois das indicações do Emmy: a série indicada a melhor série, e quantas atuações dela.
    if (!categoria.startsWith('serie')) nomes.push('emmy_serie');
    nomes.push('emmy_atuacoes');
  }
  if (!tv && tem.has('oscar:ind') && !PESSOAIS.has(categoria)) {
    if (categoria !== 'filme') nomes.push('osc_filme');
    if (categoria !== 'direcao') nomes.push('osc_direcao');
    if (!categoria.startsWith('roteiro')) nomes.push('osc_roteiro');
    nomes.push('osc_atuacoes');
    // Nas técnicas: quantas outras indicações técnicas o filme tem (o filme "de artesanato" do ano).
    if (tecnica) nomes.push('osc_tecnicas');
  }
  return nomes;
}

// Filmes com indicação ao Oscar no ano, por chave de filme: categorias e nº de atuações.
function filmesNoOscar(base, ano) {
  const f = new Map();
  for (const cat of [...CATEGORIAS, ...TECNICAS]) {
    for (const r of base.oscar?.[cat]?.[ano]?.values() ?? []) {
      const k = chaveFilme(r.filme);
      if (!k) continue;
      const x = f.get(k) ?? { cats: new Set(), atuacoes: 0, tecnicas: 0 };
      x.cats.add(cat);
      if (PESSOAIS.has(cat)) x.atuacoes++;
      if (ehTecnica.has(cat)) x.tecnicas++;
      f.set(k, x);
    }
  }
  return f;
}

// Séries com indicação ao Emmy no ano: se concorre a melhor série e quantas atuações tem.
function seriesNoEmmy(base, ano) {
  const f = new Map();
  for (const cat of TV) {
    for (const r of base.emmy?.[cat]?.[ano]?.values() ?? []) {
      const k = chaveFilme(r.filme);
      if (!k) continue;
      const x = f.get(k) ?? { serie: false, atuacoes: 0 };
      if (cat.startsWith('serie')) x.serie = true; else x.atuacoes++;
      f.set(k, x);
    }
  }
  return f;
}

// Indicações de cada filme (por chave) nos prêmios antecedentes já anunciados, em todas as categorias.
function totalPorFilme(base, ano, tem, tv = false) {
  const t = new Map();
  for (const p of PREMIOS) {
    if (!tem.has(`${p}:ind`)) continue;
    for (const [cat, porAno] of Object.entries(base[p] ?? {})) {
      // O tamanho do filme é medido nas categorias principais; o da série, nas de TV.
      if (tv ? !ehTV.has(cat) : ehTecnica.has(cat) || ehTV.has(cat)) continue;
      for (const r of porAno[ano]?.values() ?? []) {
        const k = chaveFilme(r.filme);
        if (k) t.set(k, (t.get(k) ?? 0) + 1);
      }
    }
  }
  return t;
}

const cachePaginas = new WeakMap();
function paginasDoAno(base, ano) {
  let porAno = cachePaginas.get(base);
  if (!porAno) { porAno = new Map(); cachePaginas.set(base, porAno); }
  if (!porAno.has(ano)) {
    const m = new Map();
    for (const [p, cats] of Object.entries(base)) {
      if (p === 'filmes') continue;
      for (const porA of Object.values(cats)) for (const r of porA[ano]?.values() ?? []) {
        if (!r.pagina) continue;
        const k = chaveFilme(r.filme);
        const l = m.get(k) ?? [];
        if (!l.includes(r.pagina)) l.push(r.pagina);
        m.set(k, l);
      }
    }
    porAno.set(ano, m);
  }
  return porAno.get(ano);
}

// Roteiro original ou adaptado: o Globo não separa, então um filme que outro prêmio (ou o Oscar)
// pôs na categoria oposta sai do grupo desta.
function naOposta(base, categoria, ano) {
  if (!categoria.startsWith('roteiro')) return new Set();
  const oposta = categoria === 'roteiro_original' ? 'roteiro_adaptado' : 'roteiro_original';
  const s = new Set();
  for (const p of ['oscar', 'cca', 'wga', 'bafta']) for (const k of base[p]?.[oposta]?.[ano]?.keys() ?? []) s.add(k);
  return s;
}

// Os candidatos de uma categoria num ano, com as características e (se o ano já terminou) o que
// aconteceu no Oscar. `fixos` = vencedores forçados no "e se": { premio: [chaves] }. Prêmio
// tocado conta como decidido: quem não está na lista não venceu.
export function candidatos(base, categoria, ano, eventos, { fixos = {} } = {}) {
  const tem = new Set(eventos);
  const nomes = nomesCaracteristicas(categoria, eventos);
  const alvo = alvoDe(categoria);
  const tv = ehTV.has(categoria);
  const oscar = base[alvo]?.[categoria]?.[ano]; // a lista do prêmio previsto (Oscar ou Emmy)
  const porChave = new Map();
  const pegar = (chave, reg) => {
    let c = porChave.get(chave);
    if (!c) { c = { chave, filme: reg.filme, pessoa: reg.pessoa, pagina: reg.pagina, x: {} }; porChave.set(chave, c); }
    if (!c.filme && reg.filme) c.filme = reg.filme;
    if (!c.pagina && reg.pagina) c.pagina = reg.pagina;
    if (!c.pessoa && reg.pessoa) c.pessoa = reg.pessoa;
    return c;
  };
  for (const [p, catFonte] of PRECURSORES[categoria]) {
    if (!tem.has(`${p}:ind`)) continue;
    const m = base[p]?.[catFonte]?.[ano];
    if (!m) continue;
    const fixo = fixos[p];
    for (const [chave, reg] of m) {
      const c = pegar(chave, reg);
      c.x[`${p}_ind`] = 1;
      const venceu = fixo ? fixo.includes(chave) : reg.venceu;
      if (tem.has(`${p}:venc`) && venceu) c.x[`${p}_venc`] = 1;
    }
  }
  // Críticos e festivais: somam às marcas de quem já está no grupo e põem no grupo quem venceu.
  const pessoal = PESSOAIS.has(categoria);
  const principal = ehPrincipal.has(categoria); // nas técnicas e na TV, críticos e festivais não entram
  for (const g of CRITICOS) {
    if (!principal || !tem.has(`${g}:venc`)) continue;
    for (const [chave, reg] of base[g]?.[catCritico(g, categoria)]?.[ano] ?? []) {
      const c = pegar(chave, reg);
      c.x.criticos = (c.x.criticos ?? 0) + 1;
    }
  }
  const cf = catFestival(categoria);
  if (principal && tem.has('festival:venc') && cf) {
    for (const [chave, reg] of base.festival?.[cf]?.[ano] ?? []) {
      if (cf === 'filme' && pessoal) continue;
      pegar(chave, reg).x.festival = 1;
    }
  }
  if (principal && tem.has('tiff:venc')) {
    // Prêmio do público de Toronto é do filme: em atuação, marca quem está no filme (não põe no grupo).
    const tiff = base.tiff?.filme?.[ano];
    if (tiff) {
      if (!pessoal) for (const [chave, reg] of tiff) pegar(chave, reg).x.tiff = reg.venceu ? 1 : 0.5;
      else for (const c of porChave.values()) { const r = tiff.get(chaveFilme(c.filme)); if (r) c.x.tiff = r.venceu ? 1 : 0.5; }
    }
  }
  const oposta = naOposta(base, categoria, ano);
  for (const k of [...porChave.keys()]) if (oposta.has(k) && !oscar?.has(k)) porChave.delete(k);
  if (tv) {
    // Indicados ao Emmy do ano anterior entram no grupo (quem já foi indicado tende a voltar).
    for (const [chave, reg] of base.emmy?.[categoria]?.[ano - 1] ?? []) {
      const c = pegar(chave, reg);
      c.x.emmy_ind_anterior = 1;
      if (reg.venceu) c.x.emmy_anterior = 1;
    }
  }
  if (PREMIOS.some((p) => tem.has(`${p}:ind`))) { // calculado sempre: o treino da vitória antes da lista usa
    const tot = totalPorFilme(base, ano, tem, tv);
    for (const c of porChave.values()) c.x.filme_total = (tot.get(chaveFilme(c.filme)) ?? 0) / 10;
  }
  const comOscar = tem.has(`${alvo}:ind`) && oscar?.size;
  if (comOscar) {
    // Depois das indicações, os candidatos são só os indicados.
    for (const k of [...porChave.keys()]) if (!oscar.has(k)) porChave.delete(k);
    for (const [k, reg] of oscar) pegar(k, reg);
    if (tv) {
      const series = seriesNoEmmy(base, ano);
      for (const c of porChave.values()) {
        const f = series.get(chaveFilme(c.filme)) ?? { serie: false, atuacoes: 0 };
        c.x.emmy_serie = f.serie ? 1 : 0;
        c.x.emmy_atuacoes = f.atuacoes - (PESSOAIS.has(categoria) ? 1 : 0);
      }
    }
    const filmes = tv ? new Map() : filmesNoOscar(base, ano);
    for (const c of tv ? [] : porChave.values()) {
      const f = filmes.get(chaveFilme(c.filme)) ?? { cats: new Set(), atuacoes: 0, tecnicas: 0 };
      c.x.osc_filme = f.cats.has('filme') ? 1 : 0;
      c.x.osc_direcao = f.cats.has('direcao') ? 1 : 0;
      c.x.osc_roteiro = f.cats.has('roteiro_original') || f.cats.has('roteiro_adaptado') ? 1 : 0;
      c.x.osc_atuacoes = f.atuacoes - (PESSOAIS.has(categoria) ? 1 : 0);
      if (ehTecnica.has(categoria)) c.x.osc_tecnicas = Math.max(0, f.tecnicas - 1) / 3;
    }
  }
  if (!tv && (tem.has('filmes:nota') || tem.has('filmes:bilheteria'))) {
    // A página do filme: a do candidato, ou a de qualquer linha do mesmo filme no ano.
    const paginaDe = paginasDoAno(base, ano);
    for (const c of porChave.values()) {
      // Mais de um artigo para o mesmo filme (desambiguação, redirecionamento): o primeiro com dado.
      const tem = (pg) => { const x = base.filmes.get(pg); return x && (x.mc !== '' || x.bilheteria_mi !== ''); };
      const pg = [c.pagina, ...(paginaDe.get(chaveFilme(c.filme)) ?? [])].filter(Boolean).find(tem);
      const f = pg ? base.filmes.get(pg) : null;
      const mc = f?.mc !== '' && f?.mc != null ? +f.mc : null;
      const bi = f?.bilheteria_mi !== '' && f?.bilheteria_mi != null ? +f.bilheteria_mi : null;
      c.x.nota = mc != null ? (mc - 75) / 10 : 0;
      c.x.bilheteria = bi ? Math.log10(bi) - 1.5 : 0;
    }
  }
  const lista = [...porChave.values()].map((c) => ({
    ...c,
    v: nomes.map((n) => c.x[n] ?? 0),
    indicado: oscar ? oscar.has(c.chave) : null,
    venceu: oscar ? !!oscar.get(c.chave)?.venceu : null
  }));
  // Indicados ao Oscar que não estavam no grupo (as surpresas), para o treino.
  const fora = oscar && !comOscar ? [...oscar.keys()].filter((k) => !porChave.has(k)) : [];
  const foraVenceu = fora.some((k) => oscar.get(k).venceu);
  return { nomes, lista, fora: fora.length, foraVenceu, comOscar: !!comOscar };
}

// ---------- ajuste ----------

function resolver(A, b) { // eliminação de Gauss com pivô parcial (A simétrica definida positiva)
  const n = b.length;
  const M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) {
      const f = M[i][c] / M[c][c];
      for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

// Logística binária com intercepto (não penalizado): linhas [{ v, y }].
export function ajustarLogistica(linhas, d, lambda) {
  const beta = new Array(d + 1).fill(0); // beta[0] = intercepto
  for (let it = 0; it < 50; it++) {
    const g = new Array(d + 1).fill(0);
    const H = Array.from({ length: d + 1 }, () => new Array(d + 1).fill(0));
    for (const { v, y } of linhas) {
      const z = beta[0] + v.reduce((s, x, j) => s + x * beta[j + 1], 0);
      const p = 1 / (1 + Math.exp(-z));
      const w = p * (1 - p);
      const xs = [1, ...v];
      for (let i = 0; i <= d; i++) {
        g[i] += (y - p) * xs[i];
        for (let j = 0; j <= d; j++) H[i][j] += w * xs[i] * xs[j];
      }
    }
    for (let i = 1; i <= d; i++) { g[i] -= lambda * beta[i]; H[i][i] += lambda; }
    H[0][0] += 1e-6;
    const passo = resolver(H, g);
    let maior = 0;
    for (let i = 0; i <= d; i++) { beta[i] += passo[i]; maior = Math.max(maior, Math.abs(passo[i])); }
    if (maior < 1e-8) break;
  }
  return beta;
}

// Logit condicional: grupos [{ linhas: [v], vencedor: índice }] (sem intercepto).
export function ajustarCondicional(grupos, d, lambda) {
  const beta = new Array(d).fill(0);
  if (!d) return beta;
  for (let it = 0; it < 50; it++) {
    const g = new Array(d).fill(0);
    const H = Array.from({ length: d }, () => new Array(d).fill(0));
    for (const { linhas, vencedor } of grupos) {
      const u = linhas.map((v) => v.reduce((s, x, j) => s + x * beta[j], 0));
      const mx = Math.max(...u);
      const e = u.map((x) => Math.exp(x - mx));
      const se = e.reduce((a, b) => a + b, 0);
      const p = e.map((x) => x / se);
      const media = new Array(d).fill(0);
      linhas.forEach((v, i) => v.forEach((x, j) => { media[j] += p[i] * x; }));
      for (let j = 0; j < d; j++) g[j] += linhas[vencedor][j] - media[j];
      linhas.forEach((v, i) => {
        for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) H[a][b] += p[i] * (v[a] - media[a]) * (v[b] - media[b]);
      });
    }
    for (let j = 0; j < d; j++) { g[j] -= lambda * beta[j]; H[j][j] += lambda; }
    const passo = resolver(H, g);
    let maior = 0;
    for (let j = 0; j < d; j++) { beta[j] += passo[j]; maior = Math.max(maior, Math.abs(passo[j])); }
    if (maior < 1e-8) break;
  }
  return beta;
}

// Ajusta as duas etapas de uma categoria nos anos [desde, anoAlvo), com os eventos dados.
export function ajustar(base, categoria, anoAlvo, eventos, opcoes = {}) {
  const { desde, lambdaInd, lambdaVenc, anosTreino } = { ...(ehTV.has(categoria) ? PADRAO_EMMY : PADRAO), ...opcoes };
  const alvo = alvoDe(categoria);
  const evTreino = eventos.filter((e) => e !== `${alvo}:ind`);
  const comOscar = eventos.includes(`${alvo}:ind`);
  const anos = anosTreino ?? Array.from({ length: anoAlvo - desde }, (_, i) => desde + i);
  const linhasInd = [];
  const gruposVenc = [];
  const foraPorAno = [];
  let nomesInd = null;
  for (const ano of anos) {
    if (!base[alvo]?.[categoria]?.[ano]?.size) continue;
    // Etapa 1: grupo sem a lista do Oscar.
    const pre = candidatos(base, categoria, ano, evTreino);
    nomesInd = pre.nomes;
    for (const c of pre.lista) linhasInd.push({ v: c.v, y: c.indicado ? 1 : 0 });
    foraPorAno.push(pre.fora);
    // Etapa 2: entre os indicados (com as características do Oscar se já saiu a lista).
    const pos = candidatos(base, categoria, ano, comOscar ? eventos : [...evTreino, `${alvo}:ind`]);
    const nomes = nomesCaracteristicas(categoria, comOscar ? eventos : evTreino);
    const linhas = pos.lista.map((c) => nomes.map((n) => c.x[n] ?? 0));
    const vencedor = pos.lista.findIndex((c) => c.venceu);
    if (vencedor >= 0) gruposVenc.push({ linhas, vencedor });
  }
  const nomesVenc = nomesCaracteristicas(categoria, comOscar ? eventos : evTreino);
  nomesInd ??= nomesCaracteristicas(categoria, evTreino);
  return {
    categoria,
    nomesInd,
    betaInd: comOscar ? null : ajustarLogistica(linhasInd, nomesInd.length, lambdaInd),
    nomesVenc,
    betaVenc: ajustarCondicional(gruposVenc, nomesVenc.length, lambdaVenc),
    foraPorAno,
    anos: gruposVenc.length
  };
}

const sig = (z) => 1 / (1 + Math.exp(-z));

// Chance de indicação de cada candidato (antes da lista do Oscar), pela logística.
export function chanceIndicacao(ajuste, c) {
  const b = ajuste.betaInd;
  return sig(b[0] + ajuste.nomesInd.reduce((s, n, j) => s + (c.x[n] ?? 0) * b[j + 1], 0));
}

export function utilidade(ajuste, c) {
  return ajuste.nomesVenc.reduce((s, n, j) => s + (c.x[n] ?? 0) * ajuste.betaVenc[j], 0);
}

// Chances de vitória entre os indicados (logit condicional).
export function chancesVitoria(ajuste, indicados) {
  const u = indicados.map((c) => utilidade(ajuste, c));
  const mx = Math.max(...u);
  const e = u.map((x) => Math.exp(x - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

// Monte Carlo de uma categoria. Depois das indicações, é só o logit condicional (exato).
// Antes: sorteia quantas surpresas (de fora do grupo) entram, preenche as outras vagas sorteando
// do grupo sem reposição com peso = chance/(1 − chance), e sorteia o vencedor entre os indicados.
// Uma surpresa não tem prêmio nenhum (todas as características zero).
// Devolve { cands: [{ chave, filme, pessoa, ind, venc }], foraInd (nº médio), foraVenc, rastros }.
export function simularCategoria(ajuste, cands, { k, n = 10000, rnd, comOscar = false, rastro = false }) {
  if (comOscar) {
    const p = chancesVitoria(ajuste, cands);
    const out = { cands: cands.map((c, i) => ({ chave: c.chave, filme: c.filme, pessoa: c.pessoa, ind: 1, venc: p[i] })), foraInd: 0, foraVenc: 0 };
    if (rastro) {
      let r = rnd(), i = 0;
      while (i < p.length - 1 && (r -= p[i]) > 0) i++;
      out.rastro = { indicados: cands.map((c) => c.chave), vencedor: cands[i].chave };
    }
    return out;
  }
  const pInd = cands.map((c) => Math.min(0.995, Math.max(1e-4, chanceIndicacao(ajuste, c))));
  const peso = pInd.map((p) => p / (1 - p));
  const eu = cands.map((c) => Math.exp(utilidade(ajuste, c)));
  const fora = ajuste.foraPorAno.length ? ajuste.foraPorAno : [0];
  const ind = new Float64Array(cands.length);
  const venc = new Float64Array(cands.length);
  let foraInd = 0, foraVenc = 0;
  let ultimo = null;
  const sorteios = rastro ? 1 : n;
  for (let s = 0; s < sorteios; s++) {
    const m = Math.min(k, fora[Math.floor(rnd() * fora.length)]);
    const vagasGrupo = Math.min(k - m, cands.length);
    const m2 = k - vagasGrupo; // se o grupo é menor que as vagas, o resto é surpresa
    const escolhidos = [];
    const usado = new Uint8Array(cands.length);
    let total = peso.reduce((a, b) => a + b, 0);
    for (let v = 0; v < vagasGrupo; v++) {
      let r = rnd() * total, i = 0;
      while (i < cands.length - 1 && (usado[i] || (r -= peso[i]) > 0)) i++;
      while (usado[i]) i--; // arredondamento na ponta
      usado[i] = 1; total -= peso[i]; escolhidos.push(i);
    }
    let soma = m2; // cada surpresa pesa exp(0) = 1
    for (const i of escolhidos) soma += eu[i];
    let r = rnd() * soma, vencedor = -1;
    for (const i of escolhidos) { if ((r -= eu[i]) <= 0) { vencedor = i; break; } }
    for (const i of escolhidos) ind[i]++;
    foraInd += m2;
    if (vencedor >= 0) venc[vencedor]++; else foraVenc++;
    if (rastro) ultimo = { indicados: escolhidos.map((i) => cands[i].chave), surpresas: m2, vencedor: vencedor >= 0 ? cands[vencedor].chave : null };
  }
  const out = {
    cands: cands.map((c, i) => ({ chave: c.chave, filme: c.filme, pessoa: c.pessoa, ind: ind[i] / sorteios, venc: venc[i] / sorteios })),
    foraInd: foraInd / sorteios,
    foraVenc: foraVenc / sorteios
  };
  if (rastro) out.rastro = ultimo;
  return out;
}

// Previsão de uma categoria num ano, do ajuste ao Monte Carlo.
export function preverCategoria(base, categoria, ano, eventos, { n = 10000, rnd, opcoes = {}, fixos = {}, rastro = false } = {}) {
  const evAjuste = eventosDoModelo([...new Set([...eventos, ...Object.keys(fixos).map((p) => `${p}:venc`)])]);
  const aj = ajustar(base, categoria, ano, evAjuste, opcoes);
  const { lista, comOscar } = candidatos(base, categoria, ano, evAjuste, { fixos });
  const sim = simularCategoria(aj, lista, { k: vagas(categoria, ano - 1, base), n, rnd, comOscar, rastro });
  const porChave = Object.fromEntries(lista.map((c) => [c.chave, c]));
  return { ajuste: aj, ...sim, cands: sim.cands.map((c) => ({ ...c, x: porChave[c.chave].x })) };
}

// Linha de base no estilo de Nate Silver (2009): cada prêmio pesa o quadrado da sua taxa de acerto
// histórica; vencer vale 2 pontos e ser indicado 1. Chance = pontos / soma (com um piso pequeno).
export function pesosSilver(base, categoria, anos) {
  const w = {};
  for (const [p, cf] of PRECURSORES[categoria]) {
    let ganhou = 0, acertou = 0;
    for (const a of anos) {
      const osc = base[alvoDe(categoria)]?.[categoria]?.[a];
      const pr = base[p]?.[cf]?.[a];
      if (!osc || !pr) continue;
      for (const [k, r] of pr) if (r.venceu) { ganhou++; if (osc.get(k)?.venceu) acertou++; }
    }
    w[p] = ganhou ? (acertou / ganhou) ** 2 : 0;
  }
  return w;
}

export function chancesSilver(pesos, cands) {
  const pts = cands.map((c) => 0.25 + Object.entries(pesos).reduce((s, [p, w]) => s + w * ((c.x[`${p}_ind`] ?? 0) + 2 * (c.x[`${p}_venc`] ?? 0)), 0));
  const t = pts.reduce((a, b) => a + b, 0);
  return pts.map((x) => x / t);
}
