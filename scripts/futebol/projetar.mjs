// Projeção do futebol europeu: replay de todos os jogos desde 2021-22 (11 ligas, segundas
// divisões das cinco grandes, copas da UEFA e copas nacionais), Monte Carlo do que falta de
// cada liga e das três copas da UEFA, e o que a tela precisa (inclusive o estado do modelo
// para o "e se" no navegador).
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararJogos, rodar, PADRAO } from '../../engine/futebol/modelo.mjs';
import { previsao } from '../../engine/futebol/forca.mjs';
import { simularLiga, simularUefa, classificadosChampions, potesDaChampions, championsSorteada } from '../../engine/futebol/temporada.mjs';
import { LIGAS, COMPETICOES, porId, temporadaDe, vagasDaLiga, vagasPorRanking } from '../../engine/futebol/competicoes.mjs';
import { coeficienteDe } from '../../engine/futebol/coeficiente.mjs';
import { novaLinha, somar, ordenar, copiar } from '../../engine/futebol/torneio.mjs';
import { contextoDe } from '../../engine/futebol/modelo.mjs';
import { mulberry32 } from '../../engine/rng.mjs';
import { pontosReais, clubesPorPais, pontosFifaReais } from '../../engine/futebol/pontuacao.mjs';

const arq = (f) => new URL(`../../data/futebol/${f}`, import.meta.url);
const ler = (f) => readFileSync(arq(f), 'utf8');
const r3 = (x) => (x === null || x === undefined ? null : +x.toFixed(4));

// Datas de corte da evolução do passado: cada terça-feira desde o início da temporada corrente
// (o primeiro jogo de liga) até hoje.
export function datasDeCorte() {
  const jogos = prepararJogos(ler('jogos.csv'));
  const t = Math.max(...jogos.map((j) => j.temporada));
  const ligas = jogos.filter((j) => j.temporada === t && porId[j.comp]?.tipo === 'liga' && j.gc !== null);
  if (!ligas.length) return [];
  const d = new Date(`${ligas[0].data}T12:00:00Z`), fim = ligas.at(-1).data, out = [];
  d.setUTCDate(d.getUTCDate() + 7);
  while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
  for (; d.toISOString().slice(0, 10) <= fim; d.setUTCDate(d.getUTCDate() + 7)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// ate (AAAA-MM-DD): trata como não disputado tudo de ate em diante (para refazer a evolução).
export function projetar({ n = 10000, ate = null } = {}) {
  const jogos = prepararJogos(ler('jogos.csv')).map((j) => (ate && j.data >= ate && j.gc !== null
    ? { ...j, gc: null, gf: null, pen_casa: null, pen_fora: null, estado: 'agendado' } : j));
  const times = Object.fromEntries(lerCsv(ler('times.csv')).map((t) => [t.id, t]));
  const ingestao = existsSync(arq('ingestao.json')) ? JSON.parse(ler('ingestao.json')) : { competicoes: {} };
  const coef = existsSync(arq('coeficientes.csv')) ? lerCsv(ler('coeficientes.csv')) : [];
  const p = PADRAO;
  const coeficiente = coeficienteDe(coef, times);
  const { forca, gols, ligas: ligaDe } = rodar(jogos, p, { coeficiente });

  const temporada = Math.max(...jogos.map((j) => j.temporada));
  const daTemp = jogos.filter((j) => j.temporada === temporada);
  const comPlacar = daTemp.filter((j) => j.gc !== null && porId[j.comp]?.tipo !== 'segunda');
  const atualizado = comPlacar.at(-1)?.data ?? null;
  const travado = (id) => !!ingestao.competicoes[id]?.travado;

  // Força em gols: contra o clube médio das 11 ligas, em campo neutro.
  const doze = [...new Set(daTemp.filter((j) => porId[j.comp]?.tipo === 'liga').flatMap((j) => [j.casa, j.fora]))];
  const media = { atk: 1, def: 1 };
  for (const c of doze) { media.atk *= forca.atk[c] ** (1 / doze.length); media.def *= forca.def[c] ** (1 / doze.length); }
  const fx = { atk: { ...forca.atk, MEDIA: media.atk }, def: { ...forca.def, MEDIA: media.def } };
  const golsMedios = gols._geral.total;
  const notas = {};
  const nota = (c) => {
    if (notas[c] || forca.atk[c] === undefined) return notas[c];
    const v = previsao(fx, c, 'MEDIA', { mc: golsMedios / 2, mf: golsMedios / 2, par: true });
    return (notas[c] = { ataque: +v.lC.toFixed(3), defesa: +v.lF.toFixed(3), forca: +(v.lC - v.lF).toFixed(3) });
  };
  const clube = (c) => ({ nome: times[c]?.nome ?? c, sigla: times[c]?.sigla ?? '', curto: times[c]?.curto ?? times[c]?.nome ?? c });

  // Os jogos da lista da tela: os 60 próximos de cada competição (o impacto é medido só neles).
  const listados = (lista) => lista.filter((j) => j.gc === null && j.estado !== 'cancelado').slice(0, 60);
  const proximosDe = (lista, probs, impacto) => listados(lista).map((j) => {
    const pr = previsao(forca, j.casa, j.fora, { ...ctxJogo(j) });
    return { id: j.id, data: j.data, hora: j.hora, casa: j.casa, fora: j.fora, fase: j.fase,
      p: [r3(pr.pH), r3(pr.pD), r3(pr.pA)], gols: [+pr.lC.toFixed(2), +pr.lF.toFixed(2)], sim: probs?.[j.id]?.map(r3) ?? null, impacto: impacto?.[j.id] ?? null };
  });
  const ctxJogo = (j) => { const total = (gols[j.comp] ?? gols._geral).total, pc = j.neutro ? 0.5 : p.pesoCasa; return { mc: total * pc, mf: total * (1 - pc), par: p.par }; };
  const ultimosDe = (lista) => lista.filter((j) => j.gc !== null).slice(-12).reverse().map((j) => ({ id: j.id, data: j.data, casa: j.casa, fora: j.fora, gc: j.gc, gf: j.gf }));

  const usados = new Set();
  const ligas = [];
  const ordens = {}; // liga -> ordem final de cada simulação (para a vaga extra)
  for (const L of LIGAS) {
    const js = daTemp.filter((j) => j.comp === L.id);
    if (!js.length) continue;
    if (travado(L.id)) { ligas.push({ id: L.id, nome: L.nome, travado: ingestao.competicoes[L.id] }); continue; }
    const ordemSim = (ordens[L.id] = new Array(n));
    const sim = simularLiga(forca, L, js, p, gols, { n, coletar: (s, ordem) => { ordemSim[s] = ordem; }, impacto: ate ? null : listados(js).map((j) => j.id) });
    for (const t of sim.times) usados.add(t.clube);
    const jogadas = Math.max(...sim.times.map((t) => t.atual.J));
    ligas.push({
      id: L.id, nome: L.nome, pais: L.pais, zonas: L.zonas, split: !!L.split, playoffs: !!L.playoffs,
      rodada: jogadas, total: js.length, disputados: js.filter((j) => j.gc !== null).length,
      times: sim.times.map((t) => ({ ...t, pos: t.pos.map(r3), titulo: r3(t.titulo), champions: r3(t.champions), europa: r3(t.europa), conference: r3(t.conference), rebaixa: r3(t.rebaixa),
        pontos: +t.pontos.toFixed(2), saldo: +t.saldo.toFixed(2), ...nota(t.clube) }))
        .sort((a, b) => b.pontos - a.pontos),
      proximos: proximosDe(js, sim.jogos, sim.impacto), ultimos: ultimosDe(js),
      conferencia: { football_data: ingestao.competicoes[L.id]?.football_data ?? null, divergencias: ingestao.competicoes[L.id]?.conferencia?.length ?? null }
    });
  }

  // Coeficiente de cada país na temporada, simulação a simulação (vaga extra na Champions), e
  // o ranking da FIFA para o Mundial de Clubes de 2029.
  const paisLiga = new Map();
  for (const j of jogos) { const c = porId[j.comp]; if (c?.pais && c.tipo !== 'uefa') for (const x of [j.casa, j.fora]) paisLiga.set(`${j.temporada}|${x}`, c.pais); }
  const paisMemo = new Map();
  const paisDe = (c) => {
    if (!paisMemo.has(c)) paisMemo.set(c, paisLiga.get(`${temporada}|${c}`) ?? paisLiga.get(`${temporada - 1}|${c}`) ?? coeficiente.pais(c));
    return paisMemo.get(c);
  };
  const somaPais = {}; // país -> Float64Array(n) de pontos
  const mundial = { vagas: {}, pontos: {}, campeao: new Array(n), europa: new Array(n) };
  const fifaSim = new Array(n);
  const coletar = (id) => (s, pts, campeao, fifa) => {
    for (const [c, v] of Object.entries(pts)) { const pa = paisDe(c); if (pa) (somaPais[pa] ??= new Float64Array(n))[s] += v; }
    if (id === 'champions') { mundial.campeao[s] = campeao; fifaSim[s] = fifa; }
    if (id === 'europa') mundial.europa[s] = campeao;
  };

  const uefa = [];
  for (const [k, id] of ['champions', 'europa', 'conference'].entries()) {
    const c = porId[id];
    const js = daTemp.filter((j) => j.comp === id);
    if (!js.length) continue;
    if (travado(id)) { uefa.push({ id, nome: c.nome, travado: ingestao.competicoes[id] }); continue; }
    const sim = simularUefa(forca, c, js, p, gols, { n, semente: 2027 + k, coletar: coletar(id), impacto: ate ? null : listados(js).map((j) => j.id) });
    if (!sim) continue;
    for (const t of sim.times) usados.add(t.clube);
    uefa.push({
      id, nome: c.nome,
      times: sim.times.map((t) => {
        const o = { ...t, liga: ligaDe.get(`${temporada}|${t.clube}`) ?? null, ...nota(t.clube) };
        for (const k of ['top8', 'playoff', 'oitavas', 'quartas', 'semis', 'final', 'titulo']) o[k] = r3(o[k]);
        o.pos_media = +o.pos_media.toFixed(2);
        return o;
      }).sort((a, b) => b.titulo - a.titulo),
      proximos: proximosDe(js, sim.jogos, sim.impacto), ultimos: ultimosDe(js)
    });
  }

  // Ordem final real da fase de liga (só se ela acabou), para os bônus de colocação.
  const ordemReal = (T) => (comp) => {
    const fase = jogos.filter((j) => j.temporada === T && j.comp === comp && j.fase === 'league-phase');
    if (fase.length < 100 || fase.some((j) => j.gc === null)) return null;
    const cl = [...new Set(fase.flatMap((j) => [j.casa, j.fora]))];
    const tab = Object.fromEntries(cl.map((c) => [c, novaLinha()]));
    for (const j of fase) somar(tab, j.casa, j.fora, j.gc, j.gf);
    return ordenar(cl, tab, 'saldo', [], Object.fromEntries(cl.map((c) => [c, 0])));
  };

  // Vaga extra: coeficiente do país na temporada = pontos de todos os clubes dele nas três
  // copas (prévias pela metade) / número de clubes. Os dois maiores levam uma vaga a mais na
  // Champions de 2027-28.
  let vagas_extra = null, acesso = null;
  const epsSim = new Array(n);
  if (Object.keys(somaPais).length) {
    const reais = pontosReais(jogos, temporada, ordemReal(temporada));
    const clubesP = clubesPorPais(jogos, temporada, paisDe);
    const previas = {}, atual = {};
    for (const [c, v] of Object.entries(reais)) {
      const pa = paisDe(c); if (!pa) continue;
      previas[pa] = (previas[pa] ?? 0) + (v.previas ?? 0);
      atual[pa] = (atual[pa] ?? 0) + Object.values(v).reduce((a, b) => a + b, 0);
    }
    const paises = Object.keys(clubesP);
    const coefSim = Object.fromEntries(paises.map((pa) => [pa, new Float64Array(n)]));
    for (const pa of paises) for (let s = 0; s < n; s++) coefSim[pa][s] = ((somaPais[pa]?.[s] ?? 0) + (previas[pa] ?? 0)) / clubesP[pa].size;
    const top2 = Object.fromEntries(paises.map((pa) => [pa, 0])), primeiro = { ...top2 };
    for (let s = 0; s < n; s++) {
      const o = paises.map((pa) => [pa, coefSim[pa][s]]).sort((a, b) => b[1] - a[1]);
      primeiro[o[0][0]]++; top2[o[0][0]]++; top2[o[1][0]]++;
      epsSim[s] = [o[0][0], o[1][0]];
    }
    const quantil = (arr, q) => { const a = Float64Array.from(arr).sort(); return a[Math.floor(q * (a.length - 1))]; };
    // Lista de acesso de 2028-29: ranking de 5 anos no fim desta temporada (2022-23 a 2026-27),
    // com as quatro temporadas já fechadas (data/futebol/ranking_paises.csv) e esta simulada.
    if (existsSync(arq('ranking_paises.csv'))) {
      const rk = lerCsv(ler('ranking_paises.csv')).map((r) => ({ pais: r.pais, nome: r.nome, antes: +r.c2022 + +r.c2023 + +r.c2024 + +r.c2025 }));
      const conta = Object.fromEntries(rk.map((r) => [r.pais, { pos: 0, cl: { 4: 0, 3: 0, 2: 0 }, top: 0, soma: 0 }]));
      for (let s = 0; s < n; s++) {
        const tot = rk.map((r) => [r.pais, r.antes + (coefSim[r.pais]?.[s] ?? 0)]).sort((x, y) => y[1] - x[1]);
        tot.forEach(([pa, v], i) => {
          const c = conta[pa]; c.pos += i + 1; c.soma += v; c.cl[vagasPorRanking(i + 1).champions]++;
        });
      }
      acesso = rk.map((r) => ({
        pais: r.pais, anteriores: +r.antes.toFixed(3), atual: +(r.antes + (atual[r.pais] ?? 0) / (clubesP[r.pais]?.size || 1)).toFixed(3),
        projetado: +(conta[r.pais].soma / n).toFixed(3), pos_media: +(conta[r.pais].pos / n).toFixed(2),
        champions: { 4: r3(conta[r.pais].cl[4] / n), 3: r3(conta[r.pais].cl[3] / n), 2: r3(conta[r.pais].cl[2] / n) }
      })).sort((x, y) => x.pos_media - y.pos_media);
    }
    vagas_extra = paises.map((pa) => ({
      pais: pa, clubes: clubesP[pa].size, vivos: [...clubesP[pa]].filter((c) => uefa.some((u) => u.times?.some((t) => t.clube === c))).length,
      atual: +((atual[pa] ?? 0) / clubesP[pa].size).toFixed(3),
      projetado: +(coefSim[pa].reduce((a, b) => a + b, 0) / n).toFixed(3),
      faixa: [+quantil(coefSim[pa], 0.1).toFixed(3), +quantil(coefSim[pa], 0.9).toFixed(3)],
      vaga: r3(top2[pa] / n), primeiro: r3(primeiro[pa] / n)
    })).sort((a, b) => b.projetado - a.projetado).slice(0, 20);
  }

  // Vagas europeias de 2027-28 de cada clube, simulação a simulação, com a vaga extra do país
  // quando ele fica entre os dois maiores coeficientes da temporada.
  for (const l of ligas) {
    if (l.travado || !ordens[l.id]?.[0]) continue;
    const L = porId[l.id], cont = {};
    for (let s = 0; s < n; s++) {
      const v = vagasDaLiga(L.zonas, epsSim[s]?.includes(L.pais) ? 1 : 0);
      ordens[l.id][s].forEach((c, i) => {
        const x = (cont[c] ??= [0, 0, 0]);
        if (i < v.champions) x[0]++; else if (i < v.europa) x[1]++; else if (i < v.conference) x[2]++;
      });
    }
    for (const t of l.times) { const x = cont[t.clube] ?? [0, 0, 0]; t.champions = r3(x[0] / n); t.europa = r3(x[1] / n); t.conference = r3(x[2] / n); }
  }

  // Champions de 2027-28, simulação a simulação: os 36 pela lista de acesso, a partir da ordem
  // final de cada liga e dos campeões europeus desta temporada (engine/futebol/temporada.mjs,
  // classificadosChampions), potes pelo coeficiente de clubes da UEFA, sorteio, fase de liga e
  // mata-mata, com a força de hoje (sem regressão para a temporada seguinte).
  const seguinte = { fifa: new Array(n), campeao: new Array(n), joga: {} };
  const ligasSim = LIGAS.filter((L) => ordens[L.id]?.[0]);
  if (fifaSim[0] && ligasSim.length === LIGAS.length) {
    const onze = new Set(LIGAS.map((L) => L.pais));
    const melhor = {};
    for (const j of daTemp) {
      if (porId[j.comp]?.tipo !== 'uefa') continue;
      for (const c of [j.casa, j.fora]) {
        const pa = paisDe(c), v = nota(c)?.forca;
        if (!pa || onze.has(pa) || v === undefined) continue;
        if (!melhor[pa] || v > melhor[pa][1]) melhor[pa] = [c, v];
      }
    }
    const estrangeiros = Object.values(melhor).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    const candidatos = [...new Set([...LIGAS.flatMap((L) => ordens[L.id][0]), ...estrangeiros, ...mundial.campeao, ...mundial.europa])].filter((c) => forca.atk[c] !== undefined);
    const base = { atk: Object.fromEntries(candidatos.map((c) => [c, forca.atk[c]])), def: Object.fromEntries(candidatos.map((c) => [c, forca.def[c]])) };
    const coefC = new Map(candidatos.map((c) => [c, coeficiente(c)]));
    const rnd = mulberry32(2028), ctxDe = contextoDe(p, gols);
    for (let s = 0; s < n; s++) {
      const f = copiar(base);
      const ordensS = Object.fromEntries(LIGAS.map((L) => [L.id, ordens[L.id][s]]));
      const cl = classificadosChampions({ ligas: LIGAS, ordens: ordensS, extra: epsSim[s] ?? [], titulares: [mundial.campeao[s], mundial.europa[s]], estrangeiros, f, rnd, alfa: p.alfa, ctxDe });
      if (!cl) { seguinte.fifa = null; break; }
      for (const c of cl) seguinte.joga[c] = (seguinte.joga[c] ?? 0) + 1;
      const r = championsSorteada(f, potesDaChampions(cl, mundial.campeao[s], (c) => coefC.get(c) ?? null), { rnd, alfa: p.alfa, ctxDe, paisDe });
      seguinte.fifa[s] = r.fifa; seguinte.campeao[s] = r.campeao;
    }
  }
  const com2728 = !!seguinte.fifa?.[n - 1];

  // Mundial de Clubes de 2029: 12 vagas da UEFA (a regra publicada para 32 clubes; os 48 clubes
  // ainda não têm lista de vagas). Os campeões da Champions de 2024-25 a 2027-28 entram direto;
  // o resto sai do ranking da FIFA (só Champions, as quatro temporadas), com no máximo dois
  // clubes por país, campeões incluídos (passam do limite só se forem mais de dois campeões).
  // 2026-27 e 2027-28 são simuladas; sem a de 2027-28 (alguma liga travada), o ranking fecha no
  // fim de 2026-27 guardando uma vaga para o campeão de 2027-28.
  // CENARIOS: um Mundial de 48 clubes com a mesma fatia da UEFA (12 de 32 → 18 de 48), mesmas regras.
  const VAGAS = 12, CENARIOS = [18];
  let mundial_clubes = null;
  if (fifaSim[0]) {
    const campeoes = [];
    const fifaReal = {};
    for (let T = 2024; T < temporada; T++) {
      const fin = jogos.find((j) => j.temporada === T && j.comp === 'champions' && j.fase === 'final' && j.gc !== null);
      if (fin) campeoes.push(fin.gc > fin.gf || (fin.gc === fin.gf && fin.pen_casa > fin.pen_fora) ? fin.casa : fin.fora);
      for (const [c, v] of Object.entries(pontosFifaReais(jogos, T, ordemReal(T)('champions')))) fifaReal[c] = (fifaReal[c] ?? 0) + v;
    }
    const conta = {}, soma = {};
    for (let s = 0; s < n; s++) {
      const tot = { ...fifaReal };
      for (const [c, v] of Object.entries(fifaSim[s])) tot[c] = (tot[c] ?? 0) + v;
      if (com2728) for (const [c, v] of Object.entries(seguinte.fifa[s])) tot[c] = (tot[c] ?? 0) + v;
      for (const [c, v] of Object.entries(tot)) soma[c] = (soma[c] ?? 0) + v;
      const diretos = [...new Set([...campeoes, mundial.campeao[s], ...(com2728 ? [seguinte.campeao[s]] : [])])];
      const ordem = Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([c]) => c);
      for (const V of [VAGAS, ...CENARIOS]) {
        const porPais = {};
        const dentro = new Set(diretos);
        for (const c of diretos) porPais[paisDe(c)] = (porPais[paisDe(c)] ?? 0) + 1;
        const livres = V - (com2728 ? 0 : 1) - diretos.length;
        let k = 0;
        for (const c of ordem) {
          if (k >= livres) break;
          if (dentro.has(c)) continue;
          const pa = paisDe(c);
          if ((porPais[pa] ?? 0) >= 2) continue;
          porPais[pa] = (porPais[pa] ?? 0) + 1; dentro.add(c); k++;
        }
        const cont = (conta[V] ??= {});
        for (const c of dentro) cont[c] = (cont[c] ?? 0) + 1;
      }
    }
    const nCamp = {}; for (const c of mundial.campeao) nCamp[c] = (nCamp[c] ?? 0) + 1;
    const nCamp2 = {}; if (com2728) for (const c of seguinte.campeao) nCamp2[c] = (nCamp2[c] ?? 0) + 1;
    mundial_clubes = {
      vagas: VAGAS, cenarios: CENARIOS, com_2027_28: com2728,
      campeoes: [...new Set(campeoes)],
      clubes: Object.keys(soma).map((c) => ({
        clube: c, pais: paisDe(c), real: fifaReal[c] ?? 0, pontos: +(soma[c] / n).toFixed(1),
        vaga: r3((conta[VAGAS][c] ?? 0) / n), ...Object.fromEntries(CENARIOS.map((V) => [`vaga_${V}`, r3((conta[V][c] ?? 0) / n)])), campeao: r3((nCamp[c] ?? 0) / n), ja: campeoes.includes(c),
        ...(com2728 ? { joga_2027_28: r3((seguinte.joga[c] ?? 0) / n), campeao_2027_28: r3((nCamp2[c] ?? 0) / n) } : {})
      })).sort((a, b) => b.pontos - a.pontos).slice(0, 30)
    };
  }

  // Ranking europeu: os clubes das 11 ligas e das copas da UEFA desta temporada, pela força.
  const ranking = [...usados].map((c) => ({ clube: c, liga: ligaDe.get(`${temporada}|${c}`) ?? null, ...nota(c) }))
    .sort((a, b) => b.forca - a.forca).slice(0, 100);

  // Classificação real de hoje (só jogos disputados), com as zonas de cada liga.
  const tabelaReal = (js, desempate) => {
    const cl = [...new Set(js.flatMap((j) => [j.casa, j.fora]))];
    const tab = Object.fromEntries(cl.map((c) => [c, novaLinha()])), h2h = [];
    for (const j of js) if (j.gc !== null) somar(tab, j.casa, j.fora, j.gc, j.gf, h2h);
    return ordenar(cl, tab, desempate, h2h, Object.fromEntries(cl.map((c) => [c, 0]))).map((c, i) => ({ pos: i + 1, clube: c, ...tab[c] }));
  };
  const classificacao = {
    ligas: Object.fromEntries(ligas.filter((l) => !l.travado).map((l) => {
      const L = porId[l.id], V = vagasDaLiga(L.zonas), t = tabelaReal(daTemp.filter((j) => j.comp === l.id), L.desempate), N = t.length;
      return [l.id, t.map((x) => ({ ...x, zona: x.pos === 1 ? 'titulo' : x.pos <= V.champions ? 'champions' : x.pos <= V.europa ? 'europa' : x.pos <= V.conference ? 'conference' : L.zonas.rebaixa && x.pos > N - L.zonas.rebaixa ? 'rebaixa' : null }))];
    })),
    uefa: Object.fromEntries(uefa.filter((u) => !u.travado).map((u) => [u.id, tabelaReal(daTemp.filter((j) => j.comp === u.id && j.fase === 'league-phase'), 'saldo')
      .map((x) => ({ ...x, zona: x.pos <= 8 ? 'oitavas' : x.pos <= 24 ? 'playoff' : 'fora' }))]))
  };

  for (const c of mundial_clubes?.clubes ?? []) usados.add(c.clube);
  const nomes = Object.fromEntries([...usados].map((c) => [c, clube(c)]));
  const amanha = (d, k) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  const limite = amanha(atualizado ?? '2026-01-01', 8);
  const previsoes = [...ligas, ...uefa].flatMap((l) => (l.proximos ?? []).filter((j) => j.data <= limite)
    .map((j) => ({ jogo: j.id, comp: l.id, data_jogo: j.data, casa: j.casa, fora: j.fora, prob_casa: j.p[0], prob_empate: j.p[1] })));

  const evolucao = {};
  for (const l of ligas) for (const t of l.times ?? []) evolucao[t.clube] = { liga: t.titulo, vaga_champions: t.champions };
  for (const u of uefa) for (const t of u.times ?? []) evolucao[t.clube] = { ...(evolucao[t.clube] ?? {}), [u.id]: t.titulo };
  for (const c of mundial_clubes?.clubes ?? []) evolucao[c.clube] = { ...(evolucao[c.clube] ?? {}), mundial: c.vaga };
  for (const v of vagas_extra ?? []) evolucao[`pais:${v.pais}`] = { vaga_extra: v.vaga };

  return {
    esporte: 'futebol', temporada: `${temporada}-${String((temporada + 1) % 100).padStart(2, '0')}`, atualizado, n,
    ligas, uefa, ranking, nomes, vagas_extra, acesso_2028: acesso, mundial_clubes, classificacao,
    jogos_base: jogos.filter((j) => j.gc !== null).length,
    copas: COMPETICOES.filter((c) => c.tipo === 'copa').map((c) => ({ id: c.id, nome: c.nome, jogos: daTemp.filter((j) => j.comp === c.id).length })),
    estado: {
      p, gols,
      forca: { atk: Object.fromEntries([...usados].map((c) => [c, forca.atk[c]])), def: Object.fromEntries([...usados].map((c) => [c, forca.def[c]])) },
      ligas: Object.fromEntries(ligas.filter((l) => !l.travado).map((l) => [l.id, daTemp.filter((j) => j.comp === l.id)
        .map(({ id, data, comp, casa, fora, gc, gf, estado, neutro }) => ({ id, data, comp, casa, fora, gc, gf, estado, neutro }))])),
      uefa: Object.fromEntries(uefa.filter((u) => !u.travado).map((u) => [u.id, daTemp.filter((j) => j.comp === u.id)
        .map(({ id, data, comp, fase, casa, fora, gc, gf, estado, neutro, pen_casa, pen_fora }) => ({ id, data, comp, fase, casa, fora, gc, gf, estado, neutro, pen_casa, pen_fora }))]))
    },
    previsoes, evolucao
  };
}

export { temporadaDe };
