// Projeção do Oscar: em que ponto da temporada de prêmios estamos, a chance de indicação e de
// vitória de cada candidato nas 8 categorias principais e nas 12 outras (técnicas, trilha, canção,
// animação, internacional, documentário), a previsão do Emmy (séries e atuações), o quanto cada prêmio antecedente acerta
// o Oscar e o histórico de quem ganhou o quê. O "e se" (escolher vencedores de prêmios que
// ainda não saíram) roda no navegador com o mesmo motor, a partir de data/oscar/indicacoes.csv.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { mulberry32 } from '../../engine/rng.mjs';
import { CATEGORIAS, TECNICAS, TV, PESSOAIS } from '../../engine/oscar/dados.mjs';
import { prepararBase, eventosNosDados, eventosDoModelo, preverCategoria, ajustar, PRECURSORES, PREMIOS, SINDICATOS, EXTRAS_FILME, vagas } from '../../engine/oscar/modelo.mjs';
import { correlacoes, historico, notasEBilheteria, repeticaoEmmy } from '../../engine/oscar/correlacoes.mjs';
import { chaveFilme } from '../../engine/oscar/dados.mjs';

const arq = (f) => new URL(`../../data/oscar/${f}`, import.meta.url);
const ler = (f) => readFileSync(arq(f), 'utf8');
const r4 = (x) => +x.toFixed(4);

export const NOMES_CATEGORIA = {
  filme: 'Melhor filme', direcao: 'Direção', ator: 'Ator', atriz: 'Atriz', ator_coadj: 'Ator coadjuvante',
  atriz_coadj: 'Atriz coadjuvante', roteiro_original: 'Roteiro original', roteiro_adaptado: 'Roteiro adaptado',
  fotografia: 'Fotografia', montagem: 'Montagem', direcao_arte: 'Direção de arte', figurino: 'Figurino', maquiagem: 'Maquiagem e penteado',
  som: 'Som', efeitos: 'Efeitos visuais', trilha: 'Trilha sonora', cancao: 'Canção original', animacao: 'Animação',
  internacional: 'Filme internacional', documentario: 'Documentário',
  serie_drama: 'Série de drama', serie_comedia: 'Série de comédia', serie_limitada: 'Minissérie ou antologia',
  ator_drama: 'Ator em drama', atriz_drama: 'Atriz em drama', ator_comedia: 'Ator em comédia', atriz_comedia: 'Atriz em comédia',
  ator_limitada: 'Ator em minissérie', atriz_limitada: 'Atriz em minissérie'
};
export const NOMES_PREMIO = {
  oscar: 'Oscar', globo: 'Globo de Ouro', cca: 'Critics Choice', sag: 'SAG (Actor Awards)', dga: 'DGA (diretores)',
  pga: 'PGA (produtores)', wga: 'WGA (roteiristas)', bafta: 'BAFTA',
  nyfcc: 'Críticos de Nova York', lafca: 'Críticos de Los Angeles', nbr: 'National Board of Review', nsfc: 'National Society of Film Critics',
  festival: 'Cannes, Veneza ou Berlim', tiff: 'Público de Toronto', emmy: 'Emmy',
  asc: 'ASC (fotógrafos)', ace: 'ACE Eddie (montadores)', adg: 'ADG (diretores de arte)', cdg: 'CDG (figurinistas)',
  muahs: 'MUAHS (maquiadores)', cas: 'CAS (mixagem de som)', mpse: 'MPSE (edição de som)', ves: 'VES (efeitos visuais)', annie: 'Annie (animação)'
};
const VESPERA = [...PREMIOS, ...SINDICATOS].flatMap((p) => [`${p}:ind`, `${p}:venc`]).concat('oscar:ind', 'emmy:ind');
const GRUPO = (cat) => (TV.includes(cat) ? 'emmy' : TECNICAS.includes(cat) ? 'tecnica' : 'principal');
const ANOS_HIST = (ate) => Array.from({ length: ate - 2000 }, (_, i) => 2000 + i);

function carregar() {
  const linhas = lerCsv(ler('indicacoes.csv'));
  const filmes = existsSync(arq('filmes.csv')) ? lerCsv(ler('filmes.csv')) : [];
  const calendario = existsSync(arq('calendario.csv')) ? lerCsv(ler('calendario.csv')) : [];
  return { linhas, base: prepararBase(linhas, filmes), calendario, temFilmes: filmes.length > 0 };
}

// Metacritic e bilheteria do filme do candidato, para mostrar (o modelo lê o mesmo em `x`).
function dadosFilme(base, ano, c) {
  const mc = c.x.nota != null && c.x.nota !== 0 ? Math.round(c.x.nota * 10 + 75) : null;
  const bi = c.x.bilheteria != null && c.x.bilheteria !== 0 ? +(10 ** (c.x.bilheteria + 1.5)).toFixed(1) : null;
  return { mc, bilheteria: bi };
}

// Dados do artigo do filme de uma linha qualquer (a página dela ou a de outra linha do mesmo filme).
const paginasPorAno = new Map();
function dadosPorPagina(base, ano, r) {
  if (!paginasPorAno.has(ano)) {
    const m = new Map();
    for (const [p, cats] of Object.entries(base)) {
      if (p === 'filmes') continue;
      for (const porA of Object.values(cats)) for (const x of porA[ano]?.values() ?? []) if (x.pagina) (m.get(chaveFilme(x.filme)) ?? m.set(chaveFilme(x.filme), []).get(chaveFilme(x.filme))).push(x.pagina);
    }
    paginasPorAno.set(ano, m);
  }
  const pgs = [r.pagina, ...(paginasPorAno.get(ano).get(chaveFilme(r.filme)) ?? [])].filter(Boolean);
  for (const pg of pgs) {
    const f = base.filmes.get(pg);
    if (f && (f.mc !== '' || f.bilheteria_mi !== '')) return { mc: f.mc !== '' ? +f.mc : null, bilheteria: f.bilheteria_mi !== '' ? +f.bilheteria_mi : null };
  }
  return { mc: null, bilheteria: null };
}

// O ano de filmes em disputa: o mais recente com algum dado.
function anoEmDisputa(linhas) {
  return Math.max(...linhas.map((r) => +r.ano));
}

// Para a evolução retroativa: o dia seguinte a cada evento da temporada que já está nos dados.
export function datasDeCorte() {
  const { linhas, base, calendario } = carregar();
  const ev = new Set(eventosNosDados(base, anoEmDisputa(linhas)));
  const dia = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  return calendario.filter((c) => ev.has(c.evento)).map((c) => dia(c.data));
}

// `ate` (AAAA-MM-DD): só valem os eventos do calendário antes dessa data.
export function projetar({ n = 10000, ate = null } = {}) {
  const { linhas, base, calendario, temFilmes } = carregar();
  const ano = anoEmDisputa(linhas);
  const cerimonia = ano + 1;
  const dataDe = Object.fromEntries(calendario.map((c) => [c.evento, c.data]));
  let eventos = eventosNosDados(base, ano);
  if (ate) eventos = eventos.filter((e) => dataDe[e] && dataDe[e] < ate);
  if (temFilmes) eventos.push(...EXTRAS_FILME);
  const eventosModelo = eventosDoModelo(eventos);
  const comOscar = eventos.includes('oscar:ind');
  const datas = eventos.map((e) => dataDe[e]).filter(Boolean).sort();
  const atualizado = datas.at(-1) ?? `${ano}-12-01`;

  const reDepois = new RegExp(`^(sag|dga|pga|wga|bafta|oscar|emmy|${SINDICATOS.join('|')}):`);
  const todas = [...CATEGORIAS, ...TECNICAS, ...TV];
  const comEmmy = eventos.includes('emmy:ind');
  const categorias = todas.map((cat, i) => {
    const prev = preverCategoria(base, cat, ano, eventos, { n, rnd: mulberry32(9900 + i) });
    // Notas e bilheteria para mostrar mesmo quando o modelo já não usa (de janeiro em diante).
    const vista = preverCategoria(base, cat, ano, eventos.filter((e) => !e.startsWith('globo:v') && !e.startsWith('cca:v') && !reDepois.test(e)), { n: 1, rnd: mulberry32(1) });
    const xVista = Object.fromEntries(vista.cands.map((c) => [c.chave, c.x]));
    const aj = prev.ajuste;
    const pessoal = PESSOAIS.has(cat);
    const cands = prev.cands
      .map((c) => {
        const premios = {};
        for (const [p] of PRECURSORES[cat]) {
          if (!eventos.includes(`${p}:ind`)) continue;
          premios[p] = c.x[`${p}_venc`] ? 'v' : c.x[`${p}_ind`] ? 'i' : '';
        }
        if (GRUPO(cat) === 'emmy') premios.emmy = c.x.emmy_anterior ? 'v' : c.x.emmy_ind_anterior ? 'i' : '';
        const extras = {};
        const xv = { ...(xVista[c.chave] ?? {}), ...c.x };
        if (xVista[c.chave]) for (const k of ['criticos', 'festival', 'tiff', 'nota', 'bilheteria']) if (xVista[c.chave][k] != null) xv[k] = xVista[c.chave][k];
        if (xv.criticos) extras.criticos = xv.criticos;
        if (xv.festival) extras.festival = 1;
        if (xv.tiff) extras.tiff = xv.tiff === 1 ? 'v' : 'i';
        const f = dadosFilme(base, ano, { x: xv });
        return { chave: c.chave, nome: pessoal ? c.pessoa : c.filme, filme: c.filme, pessoa: c.pessoa, ind: r4(c.ind), venc: r4(c.venc), premios, extras, ...f };
      })
      .sort((a, b) => b.venc - a.venc || b.ind - a.ind || a.nome.localeCompare(b.nome));
    // Quanto vale cada prêmio (multiplicador da chance relativa) no modelo de vitória completo.
    const completo = ajustar(base, cat, ano, VESPERA);
    return {
      id: cat,
      grupo: GRUPO(cat),
      com_lista: GRUPO(cat) === 'emmy' ? comEmmy : comOscar,
      nome: NOMES_CATEGORIA[cat],
      vagas: vagas(cat, ano - 1, base),
      candidatos: cands,
      surpresa: { ind: r4(prev.foraInd), venc: r4(prev.foraVenc) },
      modelo: {
        ind: aj.betaInd ? Object.fromEntries(aj.nomesInd.map((nm, j) => [nm, r4(aj.betaInd[j + 1])])) : null,
        venc: Object.fromEntries(aj.nomesVenc.map((nm, j) => [nm, r4(aj.betaVenc[j])])),
        completo: Object.fromEntries(completo.nomesVenc.map((nm, j) => [nm, r4(completo.betaVenc[j])]))
      }
    };
  });

  // Listas de indicados dos prêmios desta temporada (para a seção Prêmios e o "e se").
  const premios = [];
  for (const p of [...PREMIOS, ...SINDICATOS]) {
    if (!eventos.includes(`${p}:ind`)) continue;
    const vistos = new Set();
    for (const cat of [...CATEGORIAS, 'roteiro', ...TECNICAS, ...TV]) {
      const m = base[p]?.[cat]?.[ano];
      if (!m?.size) continue;
      const pessoal = PESSOAIS.has(cat);
      const subs = [...new Set([...m.values()].map((r) => r.sub || ''))];
      for (const sub of subs) {
        const id = `${p}|${cat}|${sub}`;
        if (vistos.has(id)) continue;
        vistos.add(id);
        const ind = [...m].filter(([, r]) => (r.sub || '') === sub).map(([chave, r]) => ({ chave, nome: pessoal ? r.pessoa : r.filme, filme: r.filme, venceu: eventos.includes(`${p}:venc`) && r.venceu }));
        premios.push({ premio: p, categoria: cat, grupo: cat === 'roteiro' ? 'principal' : GRUPO(cat), sub, decidido: eventos.includes(`${p}:venc`), indicados: ind });
      }
    }
  }

  const calendarioSaida = calendario.map((c) => ({
    evento: c.evento,
    premio: c.evento.split(':')[0],
    tipo: c.evento.split(':')[1],
    data: c.data,
    estimada: c.estimada === '1',
    feito: c.evento === 'oscar:venc' || c.evento === 'emmy:venc' ? false : eventos.includes(c.evento)
  }));

  const anosHist = ANOS_HIST(ano);
  const lerJson = (f) => (existsSync(arq(f)) ? JSON.parse(ler(f)) : null);
  const backtest = lerJson('backtest.json');
  const evolucao = {};
  const previsoes = [];
  for (const c of categorias) {
    for (const x of c.candidatos) {
      if (x.venc >= 0.001 || x.ind >= 0.01) evolucao[`${c.id}|${x.chave}`] = { venc: x.venc, ind: x.ind };
      const emmy = c.grupo === 'emmy';
      if (x.venc >= 0.001) previsoes.push({ jogo: `${emmy ? 'emmy' : ''}${cerimonia}:${c.id}:${x.chave}`, data_jogo: dataDe[emmy ? 'emmy:venc' : 'oscar:venc'] ?? null, indicacao: x.ind, vitoria: x.venc });
    }
  }

  return {
    esporte: 'oscar',
    temporada: `${cerimonia}`,
    ano_filmes: ano,
    cerimonia: cerimonia - 1928, // 1ª cerimônia em 1929 (filmes de 1927/28)
    atualizado,
    n,
    eventos,
    eventos_modelo: eventosModelo,
    com_oscar: comOscar,
    calendario: calendarioSaida,
    nomes_premio: NOMES_PREMIO,
    categorias,
    premios,
    correlacoes: correlacoes(base, anosHist, { categorias: todas }),
    correlacoes_extras: correlacoes(base, anosHist, { extras: true }),
    correlacoes_emmy: repeticaoEmmy(base, anosHist, TV),
    notas_bilheteria: notasEBilheteria(base, anosHist, (a, r) => dadosPorPagina(base, a, r)),
    historico: historico(base, anosHist, todas),
    anos_historico: [anosHist[0], anosHist.at(-1)],
    backtest,
    backtest_tecnicas: lerJson('backtest_tecnicas.json'),
    backtest_emmy: lerJson('backtest_emmy.json'),
    emmy: { cerimonia_ano: cerimonia, edicao: cerimonia - 1948, com_lista: comEmmy }, // 1º Emmy em 1949
    previsoes,
    evolucao
  };
}
