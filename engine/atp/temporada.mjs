// Temporada da ATP em Monte Carlo: cada torneio do calendário com a sua chave, os pontos do
// ranking e o ATP Finals no fim. A nota de cada jogador fica fixa dentro de uma simulação, mas
// varia entre simulações (a forma de um ano inteiro é incerta).
import { mulberry32, normal } from '../rng.mjs';
import { sortearChave, simularChave, potencia2, nomesRodadas, probRapida, probMista } from './torneio.mjs';

// Pontos do ranking por rodada em que o jogador caiu (V = campeão). Tabela da ATP desde 2024.
export function pontosPor(nivel, tamanho, rodada) {
  const P = potencia2(tamanho);
  switch (nivel) {
    case 'G': return { R128: 10, R64: 50, R32: 100, R16: 200, QF: 400, SF: 800, F: 1300, V: 2000 }[rodada] ?? 0;
    case 'M': return { R128: 10, R64: P === 64 ? 10 : 30, R32: 50, R16: 100, QF: 200, SF: 400, F: 650, V: 1000 }[rodada] ?? 0;
    case '500': return { R32: tamanho > 32 ? 25 : 0, R16: 50, QF: 100, SF: 200, F: 330, V: 500 }[rodada] ?? 0;
    case '250': return { R32: tamanho > 32 ? 13 : 0, R16: 25, QF: 50, SF: 100, F: 165, V: 250 }[rodada] ?? 0;
    default: return 0;
  }
}

// Vontade de jogar um torneio, pelo nível e pela agenda do ano anterior.
export function chanceDeJogar(nivel, rank, jogouAntes, nome) {
  if (nivel === 'G') return 0.97;
  if (nivel === 'M') {
    if (/monte carlo/i.test(nome)) return jogouAntes ? 0.9 : rank <= 30 ? 0.35 : 0.15;
    return rank <= 70 ? 0.93 : jogouAntes ? 0.85 : 0.55;
  }
  if (jogouAntes) return 0.75;
  return nivel === '500' ? (rank <= 30 ? 0.12 : 0.05) : 0.03;
}

const ORDEM_NIVEL = { G: 4, M: 3, '500': 2, '250': 1 };

// jogadores: [{ id, rank, notas: { duro, saibro, grama }, agenda: Set(nomes de torneio), desistencia, afastadoAte }]
//   (agenda pode vir como lista; vira Set aqui)
//   na ordem do ranking. O índice J = jogadores.length é o "entrante genérico" (qualifier,
//   convidado ou alguém fora da lista), com `generico.notas`.
// saque (opcional): { jog: [{ s, r }] na ordem dos jogadores + o genérico no fim, media: { duro, saibro, grama },
//   encolher, peso } — mistura o modelo de pontos no saque ao Elo.
// calendario: [{ id, nome, nivel, superficie, tamanho, inicio, semana, melhorDe, real }]
//   real: { pontos: Map(i → pontos), campeao: i } quando o torneio já acabou.
export function simularTemporada({ jogadores, generico, calendario, p, saque = null }, { n = 10000, semente = 2027, fora = [], campeoes = {}, rastro = false } = {}) {
  // rastro (com n = 1): devolve também o que aconteceu na temporada sorteada, para "Uma temporada"
  // campeoes: { índice do torneio no calendário: índice do jogador } ("e se")
  const rnd = mulberry32(semente);
  jogadores = jogadores.map((j) => (j.agenda instanceof Set ? j : { ...j, agenda: new Set(j.agenda) }));
  calendario = calendario.map((t) => (t.real && !(t.real.pontos instanceof Map) ? { ...t, real: { ...t.real, pontos: new Map(t.real.pontos) } } : t));
  const J = jogadores.length;
  const foraSet = new Set(fora);
  const T = calendario.length;
  const acc = {
    pontos: new Float64Array(J), pontos2: new Float64Array(J), top1: new Float64Array(J), top10: new Float64Array(J),
    finals: new Float64Array(J), tituloFinals: new Float64Array(J), slam: new Float64Array(J), titulos: new Float64Array(J),
    // por torneio: chance de cada jogador chegar às quartas, semi, final e de ser campeão
    qf: Array.from({ length: T }, () => new Float64Array(J)), sf: Array.from({ length: T }, () => new Float64Array(J)),
    fin: Array.from({ length: T }, () => new Float64Array(J)), camp: Array.from({ length: T }, () => new Float64Array(J)),
    jogou: Array.from({ length: T }, () => new Float64Array(J))
  };
  const sup = ['duro', 'saibro', 'grama'];
  const base = Object.fromEntries(sup.map((s) => [s, Float64Array.from([...jogadores.map((j) => j.notas[s]), generico.notas[s]])]));
  const notas = Object.fromEntries(sup.map((s) => [s, new Float64Array(J + 1)]));
  const supDe = (s) => (s === 'carpete' ? 'duro' : s);

  // semanas: índices do calendário agrupados pela semana de início
  const porSemana = new Map();
  calendario.forEach((t, k) => { if (!porSemana.has(t.semana)) porSemana.set(t.semana, []); porSemana.get(t.semana).push(k); });

  const trilha = rastro ? { torneios: [], finals: null, ranking: [] } : null;
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < J; i++) {
      const d = normal(rnd) * p.sigmaTemporada;
      for (const x of sup) notas[x][i] = base[x][i] + d;
    }
    for (const x of sup) notas[x][J] = base[x][J];
    const pontos = new Float64Array(J);

    for (const ks of porSemana.values()) {
      // quem quer jogar cada torneio da semana; cada jogador fica com um só (o de maior nível)
      const escolha = new Int32Array(J).fill(-1);
      for (const k of ks.slice().sort((a, b) => ORDEM_NIVEL[calendario[b].nivel] - ORDEM_NIVEL[calendario[a].nivel])) {
        const t = calendario[k];
        if (t.real) continue;
        for (let i = 0; i < J; i++) {
          if (escolha[i] >= 0 || foraSet.has(i)) continue;
          const j = jogadores[i];
          // afastado (sem jogar há meses): metade da chance de aparecer até a data de volta
          const volta = j.afastadoAte && t.inicio <= j.afastadoAte ? 0.5 : 1;
          if (rnd() < chanceDeJogar(t.nivel, j.rank, j.agenda.has(t.nome), t.nome) * (1 - j.desistencia) * volta) escolha[i] = k;
        }
      }
      for (const k of ks) if (campeoes[k] != null && !calendario[k].real) escolha[campeoes[k]] = k;
      for (const k of ks) {
        const t = calendario[k];
        if (t.real) {
          for (const [i, pts] of t.real.pontos) pontos[i] += pts;
          if (t.real.campeao != null) { acc.camp[k][t.real.campeao]++; acc.titulos[t.real.campeao]++; if (t.nivel === 'G') acc.slam[t.real.campeao]++; }
          if (trilha) trilha.torneios.push({ k, real: true, campeao: t.real.campeao ?? -1 });
          continue;
        }
        const diretos = Math.round(t.tamanho * 0.8);
        const ent = [];
        for (let i = 0; i < J && ent.length < diretos; i++) if (escolha[i] === k) ent.push(i);
        const forc = campeoes[k];
        if (forc != null && !ent.includes(forc)) ent[ent.length - 1] = forc;
        while (ent.length < t.tamanho) ent.push(J);
        const idx = ent.map((_, e) => e);
        const linhas = sortearChave(idx, t.tamanho, rnd);
        const nt = notas[supDe(t.superficie)];
        const notasEnt = ent.map((i) => nt[i]);
        const sp = supDe(t.superficie);
        const prob = saque ? (a, b) => probMista(notasEnt[a] - notasEnt[b], saque.jog[ent[a]], saque.jog[ent[b]],
          { escala: p.escala, melhorDe: t.melhorDe, media: saque.media[sp], encolher: saque.encolher, peso: saque.peso }) : null;
        const { vitorias, campeao } = simularChave(linhas, notasEnt, { escala: p.escala, melhorDe: t.melhorDe, rnd, forcado: forc != null ? ent.indexOf(forc) : -1, prob });
        const P = potencia2(t.tamanho);
        const rod = nomesRodadas(P);
        const nr = rod.length;
        for (let e = 0; e < ent.length; e++) {
          const i = ent[e];
          if (i === J) continue;
          const w = vitorias[e];
          acc.jogou[k][i]++;
          pontos[i] += pontosPor(t.nivel, t.tamanho, w >= nr ? 'V' : rod[w]);
          if (w >= nr - 3) acc.qf[k][i]++;
          if (w >= nr - 2) acc.sf[k][i]++;
          if (w >= nr - 1) acc.fin[k][i]++;
        }
        if (trilha) {
          const nr2 = nomesRodadas(potencia2(t.tamanho)).length;
          const quem = (w) => ent.map((i, e) => ({ i, w: vitorias[e] })).filter((x) => x.w >= w).sort((a, b) => b.w - a.w).map((x) => (x.i === J ? -1 : x.i));
          const finalistas = quem(nr2 - 1);
          trilha.torneios.push({ k, campeao: finalistas[0], vice: finalistas[1], semis: quem(nr2 - 2).slice(2), quartas: quem(nr2 - 3).slice(4) });
        }
        const c = ent[campeao];
        if (c !== J) {
          acc.camp[k][c]++; acc.titulos[c]++;
          if (t.nivel === 'G') acc.slam[c]++;
        }
      }
    }

    // ATP Finals: os 8 primeiros da corrida, dois grupos de 4, semifinais cruzadas.
    const corrida = Array.from({ length: J }, (_, i) => i).filter((i) => !foraSet.has(i))
      .sort((a, b) => pontos[b] - pontos[a] || a - b);
    const oito = corrida.slice(0, 8);
    for (const i of oito) acc.finals[i]++;
    const grupos = [[oito[0], oito[3], oito[4], oito[7]], [oito[1], oito[2], oito[5], oito[6]]];
    const nf = notas.duro;
    const jogo = (a, b) => (rnd() < (saque ? probMista(nf[a] - nf[b], saque.jog[a], saque.jog[b], { escala: p.escala, melhorDe: 3, media: saque.media.duro, encolher: saque.encolher, peso: saque.peso })
      : probRapida(nf[a] - nf[b], p.escala, 3)) ? a : b);
    const semis = [];
    for (const g of grupos) {
      const v = new Map(g.map((i) => [i, 0]));
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
        const w = jogo(g[a], g[b]);
        v.set(w, v.get(w) + 1); pontos[w] += 200;
      }
      semis.push([...g].sort((a, b) => v.get(b) - v.get(a) || rnd() - 0.5).slice(0, 2));
    }
    const f1 = jogo(semis[0][0], semis[1][1]), f2 = jogo(semis[1][0], semis[0][1]);
    pontos[f1] += 400; pontos[f2] += 400;
    const campeaoF = jogo(f1, f2);
    if (trilha) trilha.finals = { grupos, semifinalistas: semis, finalistas: [f1, f2], campeao: campeaoF };
    pontos[campeaoF] += 500;
    acc.tituloFinals[campeaoF]++;

    const ordem = Array.from({ length: J }, (_, i) => i).sort((a, b) => pontos[b] - pontos[a] || a - b);
    if (trilha) trilha.ranking = ordem.slice(0, 30).map((i) => ({ i, pontos: pontos[i] }));
    acc.top1[ordem[0]]++;
    for (let r = 0; r < 10; r++) acc.top10[ordem[r]]++;
    for (let i = 0; i < J; i++) { acc.pontos[i] += pontos[i]; acc.pontos2[i] += pontos[i] ** 2; }
  }

  const jog = jogadores.map((j, i) => ({
    id: j.id,
    pontos: acc.pontos[i] / n, pontos_dp: Math.sqrt(Math.max(0, acc.pontos2[i] / n - (acc.pontos[i] / n) ** 2)),
    top1: acc.top1[i] / n, top10: acc.top10[i] / n, finals: acc.finals[i] / n, titulo_finals: acc.tituloFinals[i] / n,
    slams: acc.slam[i] / n, titulos: acc.titulos[i] / n
  }));
  const torneios = calendario.map((t, k) => ({
    id: t.id,
    chances: jogadores.map((j, i) => ({ id: j.id, jogar: t.real ? null : acc.jogou[k][i] / n, qf: acc.qf[k][i] / n, sf: acc.sf[k][i] / n, final: acc.fin[k][i] / n, campeao: acc.camp[k][i] / n }))
      .filter((c) => c.campeao > 0 || c.final > 0.002)
      .sort((a, b) => b.campeao - a.campeao || b.final - a.final)
  }));
  return trilha ? { n, jogadores: jog, torneios, rastro: trilha } : { n, jogadores: jog, torneios };
}
