// Projeção da ATP: Elo de cada jogador (base até ANO_BASE + partidas recentes), simulação da
// temporada inteira (cada torneio, pontos, ranking de fim de ano, ATP Finals) e das chaves já
// publicadas. Exporta `projetar()` no contrato de scripts/esportes.mjs.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararPartidas, tipoPlacar, chaveDeNome, NIVEIS } from '../../engine/atp/dados.mjs';
import { replay } from '../../engine/atp/replay.mjs';
import { PADRAO, notaEm, probPartida, envelhecer, deltaIdade } from '../../engine/atp/modelo.mjs';
import { simularTemporada, pontosPor } from '../../engine/atp/temporada.mjs';
import { simularChave, potencia2, nomesRodadas, probMista } from '../../engine/atp/torneio.mjs';
import { novoEstadoSaque, atualizarSaque, PADRAO_SAQUE } from '../../engine/atp/saque.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

const DIR = new URL('../../data/atp/', import.meta.url);
const ler = (f) => readFileSync(new URL(f, DIR), 'utf8');
const lerSe = (f, padrao) => (existsSync(new URL(f, DIR)) ? ler(f) : padrao);

export const PARAMS_TEMPORADA = {
  sigmaTemporada: 60,     // incerteza da nota de um jogador ao longo de um ano (pontos de Elo)
  desistenciaBase: 0.04,  // chance de faltar a um torneio que quer jogar
  desistenciaPorAbandono: 0.03,
  semanasAfastado: 10     // sem jogar há mais que isso no fim da temporada: perde janeiro
};

const r1 = (x) => Math.round(x * 10) / 10;
const r4 = (x) => +x.toFixed(4);
const diaMais = (d, dias) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return x.toISOString().slice(0, 10);
};
const semanaDe = (d) => Math.floor((Date.parse(`${d}T00:00:00Z`) / 864e5 + 3) / 7); // semanas começando na segunda

function estadoInicial() {
  const base = JSON.parse(ler('elo_base.json'));
  const jog = {};
  for (const [id, j] of Object.entries(base.jogadores)) jog[id] = { id, ...j, sup: { ...j.sup }, nSup: { ...j.nSup } };
  return { p: PADRAO, jog, nasc: { ...(base.nascimento ?? {}) }, ano: base.ano ?? null };
}

function saqueInicial() {
  const base = JSON.parse(ler('elo_base.json')).saque;
  const e = novoEstadoSaque(PADRAO_SAQUE);
  if (base) { e.media = { ...base.media }; for (const [id, j] of Object.entries(base.jog)) e.jog[id] = { ...j }; }
  return e;
}

// Resumo de cada torneio de um ano a partir das partidas: datas, nível, chave, campeão e
// rodada em que cada jogador caiu.
function torneiosDoAno(partidas, ano) {
  const t = new Map();
  for (const m of partidas) {
    if (!m.data.startsWith(String(ano)) || !['G', 'M', '500', '250', 'F'].includes(m.nivel)) continue;
    let x = t.get(m.torneio_id);
    if (!x) t.set(m.torneio_id, x = { id: m.torneio_id, nome: m.torneio, nivel: m.nivel, superficie: m.superficie, tamanho: m.chave, inicio: m.data, fim: m.data, melhorDe: m.melhor_de, partidas: [] });
    if (m.data < x.inicio) x.inicio = m.data;
    if (m.data > x.fim) x.fim = m.data;
    x.partidas.push(m);
  }
  for (const x of t.values()) {
    x.final = x.partidas.find((m) => m.rodada === 'F') ?? null;
    x.jogadores = new Set(x.partidas.flatMap((m) => [m.vencedor_id, m.perdedor_id]));
  }
  return [...t.values()].sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
}

// Pontos reais de um torneio já terminado: a rodada em que cada um perdeu, e o campeão.
function pontosReais(t) {
  const pts = new Map();
  for (const m of t.partidas) {
    if (m.rodada === 'RR' || m.rodada === 'BR') continue;
    pts.set(m.perdedor_id, pontosPor(t.nivel, t.tamanho, m.rodada));
  }
  if (t.final) pts.set(t.final.vencedor_id, pontosPor(t.nivel, t.tamanho, 'V'));
  return pts;
}

// `ate` (AAAA-MM-DD): trata como não disputado tudo de `ate` em diante (para refazer a evolução).
// O ranking da ESPN não tem histórico; com `ate`, a ordem e a lista de jogadores são as de hoje.
export function projetar({ n = 10000, ate = null } = {}) {
  const partidas = prepararPartidas(ler('partidas.csv'), lerCsv).filter((m) => !ate || m.data < ate);
  const { estado } = replay(partidas, PADRAO, { estado: estadoInicial() });
  const saque = saqueInicial();
  let comEstatistica = 0;
  for (const m of partidas) if (tipoPlacar(m.placar) !== 'wo' && atualizarSaque(saque, m)) comEstatistica++;
  const sq = (id) => saque.jog[id] ?? { s: PADRAO_SAQUE.inicialS, r: PADRAO_SAQUE.inicialR };
  const supM = (s) => (s === 'carpete' ? 'duro' : s);
  const opcoesMista = (superficie, melhorDe) => ({ escala: PADRAO.escala, melhorDe, media: saque.media[supM(superficie)], encolher: PADRAO_SAQUE.encolher, peso: PADRAO_SAQUE.peso });
  const ultimo = partidas.at(-1).data;
  const anoUltimo = +ultimo.slice(0, 4);
  // Em dezembro a temporada que interessa é a seguinte.
  const temporada = ultimo.slice(5, 7) === '12' ? anoUltimo + 1 : anoUltimo;
  const anterior = temporada - 1;
  // Virada para a temporada ainda sem partidas: a nota anda o que a idade costuma render.
  const eloAntesIdade = Object.fromEntries(Object.values(estado.jog).map((j) => [j.id, j.elo]));
  if (estado.ano < temporada) { envelhecer(estado, temporada); estado.ano = temporada; }
  const idadeDe = (id) => (estado.nasc[id] == null ? null : Math.floor(temporada - estado.nasc[id]));
  const ajusteIdade = (id) => Math.round((estado.jog[id].elo - eloAntesIdade[id]) * 10) / 10;

  // Índice de nomes para casar o ranking da ESPN com os ids da base.
  const porNome = new Map();
  for (const j of Object.values(estado.jog)) {
    const k = chaveDeNome(j.nome);
    const ja = porNome.get(k);
    if (!ja || (j.ultima ?? '') > (ja.ultima ?? '')) porNome.set(k, j);
  }
  const porSobrenome = new Map();
  for (const j of Object.values(estado.jog)) {
    if ((j.ultima ?? '') < `${anterior - 1}-01-01`) continue;
    const partes = chaveDeNome(j.nome).split(' ');
    const k = `${partes[0][0]} ${partes.at(-1)}`;
    porSobrenome.set(k, porSobrenome.has(k) ? null : j);
  }
  const achar = (nome) => {
    const k = chaveDeNome(nome);
    if (porNome.has(k)) return porNome.get(k);
    const partes = k.split(' ');
    return porSobrenome.get(`${partes[0][0]} ${partes.at(-1)}`) ?? null;
  };

  const ranking = lerCsv(lerSe('ranking.csv', 'posicao,nome,pontos,espn_id,chave\n'));
  const dataRanking = lerSe('ranking_data.txt', '').trim() || null;

  // Abandonos, W.O. e última partida de cada um nos últimos 12 meses.
  const desde = diaMais(ultimo, -365);
  const saude = {};
  for (const m of partidas.filter((x) => x.data >= desde)) {
    const tipo = tipoPlacar(m.placar);
    for (const [id, perdeu] of [[m.vencedor_id, false], [m.perdedor_id, true]]) {
      const s = (saude[id] ??= { partidas: 0, abandonos: 0, wo: 0, ultima: null, eventos: [] });
      if (tipo !== 'wo') s.partidas++;
      if (perdeu && tipo === 'abandono') { s.abandonos++; s.eventos.push({ data: m.data, torneio: m.torneio, tipo: 'abandono', rodada: m.rodada }); }
      if (perdeu && tipo === 'wo') { s.wo++; s.eventos.push({ data: m.data, torneio: m.torneio, tipo: 'W.O.', rodada: m.rodada }); }
      if (tipo !== 'wo' || !perdeu) s.ultima = m.data > (s.ultima ?? '') ? m.data : s.ultima;
    }
  }

  const doAnterior = torneiosDoAno(partidas, anterior);
  const daTemporada = torneiosDoAno(partidas, temporada);
  const fimDoCircuito = doAnterior.filter((t) => t.nivel !== 'F').at(-1)?.fim ?? `${anterior}-11-15`;
  const P = PARAMS_TEMPORADA;

  // Jogadores da simulação: o ranking da ESPN, casado com a base.
  const jogadores = [];
  const semCasar = [];
  for (const r of ranking) {
    const j = achar(r.nome);
    if (!j) { semCasar.push(r.nome); continue; }
    if (jogadores.some((x) => x.id === j.id)) continue;
    const s = saude[j.id] ?? { partidas: 0, abandonos: 0, wo: 0, ultima: j.ultima, eventos: [] };
    const semanasSem = s.ultima ? Math.max(0, Math.round((Date.parse(fimDoCircuito) - Date.parse(s.ultima)) / (7 * 864e5))) : 52;
    const afastado = semanasSem > P.semanasAfastado;
    jogadores.push({
      id: j.id, nome: j.nome, rank: +r.posicao, pontosAtp: +r.pontos,
      notas: { duro: notaEm(estado, j, 'duro'), saibro: notaEm(estado, j, 'saibro'), grama: notaEm(estado, j, 'grama') },
      agenda: new Set(doAnterior.filter((t) => t.jogadores.has(j.id)).map((t) => t.nome)),
      desistencia: Math.min(0.3, P.desistenciaBase + P.desistenciaPorAbandono * (s.abandonos + s.wo)),
      afastadoAte: afastado ? `${temporada}-02-01` : null,
      saude: { ...s, semanasSem, afastado }
    });
  }
  // Entrante genérico (qualifier, convidado, fora da lista): a média de quem está entre 100 e 150, menos 40.
  const faixa = jogadores.filter((j) => j.rank > 100 && j.rank <= 150);
  const media = (s) => faixa.reduce((a, j) => a + j.notas[s], 0) / Math.max(1, faixa.length) - 40;
  const generico = { notas: { duro: media('duro'), saibro: media('saibro'), grama: media('grama') } };
  const mediaSq = (k) => faixa.reduce((a, j) => a + sq(j.id)[k], 0) / Math.max(1, faixa.length);
  const saqueGen = { s: mediaSq('s') - 0.01, r: mediaSq('r') - 0.01 };
  const saqueSim = { jog: [...jogadores.map((j) => ({ s: sq(j.id).s, r: sq(j.id).r })), saqueGen], media: saque.media, encolher: PADRAO_SAQUE.encolher, peso: PADRAO_SAQUE.peso };

  // Calendário da temporada: o do ano anterior, 52 semanas depois. Torneio da temporada que já
  // terminou entra com os pontos reais.
  const idx = new Map(jogadores.map((j, i) => [j.id, i]));
  const calendario = doAnterior.filter((t) => t.nivel !== 'F').map((t) => {
    const inicio = diaMais(t.inicio, 364);
    const feito = daTemporada.find((x) => x.nome === t.nome && x.final);
    let real = null;
    if (feito) {
      const pts = new Map();
      for (const [id, v] of pontosReais(feito)) if (idx.has(id)) pts.set(idx.get(id), v);
      real = { pontos: pts, campeao: idx.get(feito.final.vencedor_id) ?? null };
    }
    return { id: t.id.replace(/^\d{4}/, String(temporada)), nome: t.nome, nivel: t.nivel, superficie: t.superficie, tamanho: t.tamanho,
      inicio: feito?.inicio ?? inicio, semana: semanaDe(inicio), melhorDe: t.nivel === 'G' ? 5 : 3, real,
      campeao_anterior: t.final ? t.final.vencedor : null };
  });

  const sim = simularTemporada({ jogadores, generico, calendario, p: { escala: PADRAO.escala, sigmaTemporada: P.sigmaTemporada }, saque: saqueSim }, { n });

  // Chaves publicadas (ESPN): simulação com a chave real.
  const chaves = JSON.parse(lerSe('chaves.json', '[]'));
  const chavesSim = [];
  for (const ev of chaves) {
    const r1 = ev.jogos.filter((j) => /round 1|1st round|first round/i.test(j.rodada ?? ''));
    const nomes = r1.flatMap((j) => j.lados.map((l) => l.nome));
    if (!r1.length || nomes.filter((x) => x && x !== 'TBD').length < nomes.length * 0.75) {
      chavesSim.push({ id: ev.id, nome: ev.nome, inicio: ev.inicio, fim: ev.fim, local: ev.local, publicada: false });
      continue;
    }
    const doCal = calendario.find((t) => ev.nome.toLowerCase().includes(t.nome.toLowerCase().replace(/ masters$/, '')));
    const superficie = doCal?.superficie ?? 'duro';
    const melhorDe = ev.major ? 5 : 3;
    const lados = r1.flatMap((j) => [...j.lados].sort((a, b) => a.ordem - b.ordem));
    const ids = lados.map((l) => (l.nome && l.nome !== 'TBD' ? achar(l.nome) : null));
    const notas = ids.map((j) => (j ? notaEm(estado, j, superficie) : generico.notas[superficie === 'carpete' ? 'duro' : superficie]));
    const Pn = potencia2(lados.length);
    const linhas = lados.map((_, i) => i);
    while (linhas.length < Pn) linhas.push(-1);
    // resultados já disputados
    const fixos = new Map();
    const posDe = new Map(lados.map((l, i) => [l.nome, i]));
    const rod = nomesRodadas(Pn);
    for (const j of ev.jogos) {
      const venc = j.lados.find((l) => l.venceu);
      if (!venc) continue;
      const [a, b] = j.lados.map((l) => posDe.get(l.nome));
      if (a === undefined || b === undefined) continue;
      for (let k = 0; k < rod.length; k++) fixos.set(`${k}|${a}|${b}`, posDe.get(venc.nome));
    }
    const rnd = mulberry32(7);
    const N = 20000;
    const alcance = lados.map(() => new Float64Array(rod.length + 1));
    for (let s = 0; s < N; s++) {
      const sqs = ids.map((j) => (j ? sq(j.id) : saqueGen));
      const om = opcoesMista(superficie, melhorDe);
      const prob = (a, b) => probMista(notas[a] - notas[b], sqs[a], sqs[b], om);
      const { vitorias } = simularChave(linhas, notas, { escala: PADRAO.escala, melhorDe, rnd, fixos, prob });
      vitorias.forEach((w, i) => { for (let k = 1; k <= w; k++) alcance[i][k]++; });
    }
    chavesSim.push({
      id: ev.id, nome: ev.nome, inicio: ev.inicio, fim: ev.fim, local: ev.local, publicada: true, superficie, rodadas: [...rod.slice(1), 'V'],
      jogadores: lados.map((l, i) => ({ nome: l.nome, seed: l.seed, id: ids[i]?.id ?? null, elo: Math.round(notas[i]),
        chances: Array.from(alcance[i]).slice(1).map((c) => r4(c / N)) })).sort((a, b) => b.chances.at(-1) - a.chances.at(-1)),
      jogos: r1.map((j) => {
        const [a, b] = [...j.lados].sort((x, y) => x.ordem - y.ordem);
        const ja = a.nome && achar(a.nome), jb = b.nome && achar(b.nome);
        return { id: j.id, data: j.data?.slice(0, 10), a: a.nome, b: b.nome, seed_a: a.seed, seed_b: b.seed,
          prob_a: ja && jb ? r4(probMista(notaEm(estado, ja, superficie) - notaEm(estado, jb, superficie), sq(ja.id), sq(jb.id), opcoesMista(superficie, melhorDe))) : null,
          prob_elo: ja && jb ? r4(probPartida(estado, ja, jb, superficie, melhorDe)) : null, estado: j.estado };
      })
    });
  }

  // Corrida da temporada: pontos reais dos torneios já terminados.
  const corrida = new Float64Array(jogadores.length);
  for (const t of calendario) if (t.real) for (const [i, v] of t.real.pontos) corrida[i] += v;
  const porId = new Map(sim.jogadores.map((x) => [x.id, x]));
  const tabela = jogadores.map((j) => {
    const s = porId.get(j.id);
    const e = estado.jog[j.id];
    return {
      saque: +(saque.media.duro + PADRAO_SAQUE.encolher * sq(j.id).s).toFixed(4), devolucao: +(1 - saque.media.duro + PADRAO_SAQUE.encolher * sq(j.id).r).toFixed(4),
      id: j.id, nome: j.nome, rank: j.rank, pontos_atp: j.pontosAtp, corrida: corrida[jogadores.indexOf(j)], idade: idadeDe(j.id), ajuste_idade: ajusteIdade(j.id),
      elo: r1(e.elo), duro: r1(e.sup.duro), saibro: r1(e.sup.saibro), grama: r1(e.sup.grama), partidas: e.n,
      pontos: Math.round(s.pontos), pontos_dp: Math.round(s.pontos_dp), top1: r4(s.top1), top10: r4(s.top10),
      finals: r4(s.finals), titulo_finals: r4(s.titulo_finals), slams: r4(s.slams), titulos: r4(s.titulos)
    };
  });

  // Elo: os 60 melhores na nota geral entre quem jogou nos últimos 12 meses.
  const elo = Object.values(estado.jog).filter((j) => (j.ultima ?? '') >= desde && j.n >= 20)
    .sort((a, b) => b.elo - a.elo).slice(0, 60)
    .map((j) => ({ id: j.id, nome: j.nome, idade: idadeDe(j.id), ajuste_idade: ajusteIdade(j.id), elo: r1(j.elo), duro: r1(j.sup.duro), saibro: r1(j.sup.saibro), grama: r1(j.sup.grama),
      partidas: j.n, rank: jogadores.find((x) => x.id === j.id)?.rank ?? null }));

  const saudeTabela = jogadores.filter((j) => j.saude.abandonos + j.saude.wo > 0 || j.saude.afastado)
    .map((j) => ({ id: j.id, nome: j.nome, rank: j.rank, abandonos: j.saude.abandonos, wo: j.saude.wo, partidas: j.saude.partidas,
      ultima: j.saude.ultima, semanas_sem_jogar: j.saude.semanasSem, afastado: j.saude.afastado, desistencia: r4(j.desistencia), eventos: j.saude.eventos }))
    .sort((a, b) => b.afastado - a.afastado || (a.afastado ? a.rank - b.rank : b.abandonos + b.wo - (a.abandonos + a.wo) || a.rank - b.rank));

  const nomeDe = new Map(jogadores.map((j) => [j.id, j.nome]));
  const torneios = calendario.map((t, k) => ({
    id: t.id, nome: t.nome, nivel: t.nivel, nivel_nome: NIVEIS[t.nivel], superficie: t.superficie, tamanho: t.tamanho, inicio: t.inicio,
    melhor_de: t.melhorDe, terminado: !!t.real, campeao_anterior: t.campeao_anterior,
    chances: sim.torneios[k].chances.slice(0, 16).map((c) => ({ ...c, nome: nomeDe.get(c.id), jogar: c.jogar == null ? null : r4(c.jogar), qf: r4(c.qf), sf: r4(c.sf), final: r4(c.final), campeao: r4(c.campeao) }))
  }));

  const previsoes = chavesSim.filter((c) => c.publicada).flatMap((c) => c.jogos.filter((j) => j.prob_a != null && j.estado !== 'STATUS_FINAL')
    .map((j) => ({ jogo: j.id, torneio: c.nome, data_jogo: j.data, a: j.a, b: j.b, prob_a: j.prob_a })));

  return {
    esporte: 'atp', temporada, atualizado: ultimo, n: sim.n, ranking_data: dataRanking,
    parametros: { ...PADRAO, ...PARAMS_TEMPORADA, saque: { ...PADRAO_SAQUE, media: saque.media, partidas_com_estatistica: comEstatistica } },
    curva_idade: PADRAO.curvaIdade,
    jogadores: tabela, elo, torneios,
    // classificação de hoje: ranking da ATP (52 semanas) e corrida da temporada
    classificacao: tabela.map(({ id, nome, rank, pontos_atp, corrida, idade }) => ({ id, nome, rank, pontos_atp, corrida, idade })), chaves: chavesSim, saude: saudeTabela, sem_casar: semCasar,
    generico: { duro: r1(generico.notas.duro), saibro: r1(generico.notas.saibro), grama: r1(generico.notas.grama) },
    // para o "e se" no aparelho
    modelo: {
      jogadores: jogadores.map((j) => ({ id: j.id, rank: j.rank, notas: { duro: r1(j.notas.duro), saibro: r1(j.notas.saibro), grama: r1(j.notas.grama) },
        agenda: [...j.agenda], desistencia: r4(j.desistencia), afastadoAte: j.afastadoAte })),
      generico: { notas: generico.notas },
      calendario: calendario.map((t) => ({ ...t, real: t.real ? { pontos: [...t.real.pontos], campeao: t.real.campeao } : null })),
      p: { escala: PADRAO.escala, sigmaTemporada: P.sigmaTemporada },
      saque: { ...saqueSim, jog: saqueSim.jog.map((x) => ({ s: +x.s.toFixed(4), r: +x.r.toFixed(4) })) }
    },
    previsoes,
    evolucao: Object.fromEntries(tabela.filter((j) => j.finals >= 0.01 || j.rank <= 20).map((j) => [j.id, { finals: j.finals, top1: j.top1, slams: j.slams }]))
  };
}
