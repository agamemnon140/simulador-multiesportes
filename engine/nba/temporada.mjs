// Monte Carlo da temporada da NBA: o que falta da temporada regular, play-in (7º a 10º de
// cada conferência) e playoffs em melhor de sete (mando 2-2-1-1-1, chave fixa sem
// reclassificação, final com mando de quem fez mais vitórias).
//
// Força de cada jogo: Elo do time (que anda dentro da simulação) misturado à força dos
// jogadores. Cada lesionado fica fora até a data prevista de volta (engine/nba/lesoes.mjs lê o
// prazo da nota da ESPN) e volta com os minutos de quando jogava. Jogadores tirados no "e se"
// e lesões de fim de temporada ficam fora da temporada inteira. Cada simulação sorteia um desvio de força por time (desvio
// padrão de 0,8 ponto por 48 min), que vale a temporada toda.
//
// Desempate (simplificado): confronto direto entre os empatados, campanha na conferência,
// saldo de pontos, sorteio.
import { mulberry32, normal } from '../rng.mjs';
import { diferenca, probElo, atualizarElo } from './modelo.mjs';
import { forcaTime } from './jogadores.mjs';
import { ehFinalDaCopa } from './replay.mjs';
import { criarImpacto } from '../impacto.mjs';
import { campanhaDe, copiarCampanha, encerrar, posicaoTravada } from './travado.mjs';

function dataMais(d, dias) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return x.toISOString().slice(0, 10);
}

function sortearMargem(e, d, rnd) {
  const casaVence = rnd() < probElo(d);
  const mu = d / e.p.eloPorPonto;
  for (let i = 0; i < 20; i++) {
    const m = Math.round(mu + e.p.dpMargem * normal(rnd));
    if (m !== 0 && (m > 0) === casaVence) return m;
  }
  return casaVence ? 4 : -4;
}

// conf: { idTime: 'Leste' | 'Oeste' }
export function simularTemporada(elo, jog, jogos, conf, opcoes = {}) {
  const { n = 10000, semente = 2027, escolhas = {}, lesionados = [], tirados = [], hoje, diasLesao = 7, voltam = {}, dpForca = 0.8, rastro: querRastro = false, impacto: idsImpacto = null } = opcoes;
  let rastro = null;
  const rnd = mulberry32(semente);
  const times = Object.keys(conf);
  const reg = jogos.filter((j) => j.tipo === 'REG' && !ehFinalDaCopa(j));
  const feitos = reg.filter((j) => j.placar_casa !== null);
  const faltam = reg.filter((j) => j.placar_casa === null);
  const ref = hoje ?? feitos.at(-1)?.data ?? faltam[0]?.data;
  // lesionados: { atleta: data de volta | 'fim' } ou, no formato antigo, lista de quem fica
  // fora pelos próximos `diasLesao` dias.
  const volta = Array.isArray(lesionados)
    ? Object.fromEntries(lesionados.map((a) => [a, dataMais(ref, diasLesao)]))
    : lesionados;
  const foraTemporada = new Set([...tirados, ...Object.keys(volta).filter((a) => volta[a] === 'fim')]);
  const lesionadosDe = {};
  for (const t of times) {
    const doTime = new Set([...Object.keys(jog.minutos[t] ?? {}), ...Object.keys(voltam[t] ?? {})]);
    lesionadosDe[t] = Object.keys(volta).filter((a) => volta[a] !== 'fim' && doTime.has(a));
  }
  // Força do time numa data: sem quem ainda não voltou. Guardada por conjunto de ausentes.
  const cache = {};
  const forcaEm = (t, data, playoff = false) => {
    const fora = lesionadosDe[t].filter((a) => data === null || volta[a] > data);
    const chave = `${t}|${playoff ? 'po|' : ''}${fora.join(',')}`;
    if (cache[chave] === undefined) cache[chave] = forcaTime(jog, t, { fora: new Set([...foraTemporada, ...fora]), volta: voltam[t], playoff });
    return cache[chave];
  };
  const forca = { cheio: {}, desfalcado: {} };
  for (const t of times) {
    forca.cheio[t] = forcaEm(t, '9999');
    forca.desfalcado[t] = forcaEm(t, ref);
  }
  // Playoffs: começam uns dias depois do último jogo da temporada regular.
  const inicioPlayoff = dataMais(reg.at(-1)?.data ?? ref, 4);
  const forcaPlayoffTime = Object.fromEntries(times.map((t) => [t, forcaEm(t, inicioPlayoff, !!elo.p.minutosPlayoff)]));
  // Incerteza da força: em cada simulação cada time recebe um desvio que vale a temporada
  // inteira (troca, lesão longa, evolução de jovem), além da sorte de cada jogo.
  let desvio = {};
  const base = Object.fromEntries(faltam.map((j) => [j.id, { casa: forcaEm(j.casa, j.data ?? null), fora: forcaEm(j.fora, j.data ?? null) }]));
  const forcaDoJogo = (j) => ({ casa: base[j.id].casa + desvio[j.casa], fora: base[j.id].fora + desvio[j.fora] });
  const forcaPlayoff = (casa, fora) => ({ casa: forcaPlayoffTime[casa] + desvio[casa], fora: forcaPlayoffTime[fora] + desvio[fora] });

  const res = Object.fromEntries(times.map((t) => [t, {
    vitorias: 0, top6: 0, playin: 0, playoffs: 0, seed1: 0, semis: 0, final_conf: 0, final: 0, titulo: 0, seeds: Array(15).fill(0)
  }]));
  // Quem chega a um jogo com a posição travada perde elo.p.travado pontos naquela simulação.
  const campanha = campanhaDe(reg, conf);
  const pTravado = Object.fromEntries(faltam.map((j) => [j.id, [0, 0]]));
  const dias = [];
  for (const j of faltam) if (dias.at(-1)?.[0].data === j.data) dias.at(-1).push(j); else dias.push([j]);
  const probJogo = Object.fromEntries(faltam.map((j) => [j.id, 0]));
  // impacto: ids dos jogos que faltam cujo efeito em playoffs e top 6 (fugir do play-in) se mede.
  const imp = idsImpacto ? criarImpacto(idsImpacto, times, ['playoffs', 'top6'], 2) : null;

  for (let i = 0; i < n; i++) {
    desvio = Object.fromEntries(times.map((t) => [t, dpForca * normal(rnd)]));
    const e = { ...elo, elo: { ...elo.elo } };
    const v = Object.fromEntries(times.map((t) => [t, 0]));
    const vConf = Object.fromEntries(times.map((t) => [t, 0]));
    const saldo = Object.fromEntries(times.map((t) => [t, 0]));
    const h2h = {};
    const registrar = (j, m) => {
      const [venc, perd] = m > 0 ? [j.casa, j.fora] : [j.fora, j.casa];
      v[venc]++;
      if (conf[j.casa] === conf[j.fora]) vConf[venc]++;
      saldo[j.casa] += m; saldo[j.fora] -= m;
      h2h[`${venc}|${perd}`] = (h2h[`${venc}|${perd}`] ?? 0) + 1;
    };
    for (const j of feitos) registrar(j, j.placar_casa - j.placar_fora);
    const camp = copiarCampanha(campanha);
    const desconto = {};
    for (const dia of dias) {
      // a situação é a do começo do dia: jogos do mesmo dia não se enxergam
      for (const j of dia) {
        const c = posicaoTravada(camp, j.casa), f = posicaoTravada(camp, j.fora);
        if (!c && !f) continue;
        if (c) pTravado[j.id][0]++;
        if (f) pTravado[j.id][1]++;
        desconto[j.id] = { casa: c ? elo.p.travado ?? 0 : 0, fora: f ? elo.p.travado ?? 0 : 0 };
      }
      for (const j of dia) {
        const d = diferenca(e, j, forcaDoJogo(j), desconto[j.id]);
        let m;
        if (escolhas[j.id] === 'casa') m = Math.max(1, Math.abs(sortearMargem(e, Math.abs(d), rnd)));
        else if (escolhas[j.id] === 'fora') m = -Math.max(1, Math.abs(sortearMargem(e, Math.abs(d), rnd)));
        else m = sortearMargem(e, d, rnd);
        if (m > 0) probJogo[j.id]++;
        if (imp) imp.resultado(j.id, m > 0 ? 0 : 1);
        atualizarElo(e, j, m, desconto[j.id]);
        registrar(j, m);
        encerrar(camp, j.casa, j.fora, m);
      }
    }

    const sorteio = Object.fromEntries(times.map((t) => [t, rnd()]));
    const ordenar = (lista) => {
      const grupos = {};
      for (const t of lista) (grupos[v[t]] ??= []).push(t);
      return Object.keys(grupos).map(Number).sort((a, b) => b - a).flatMap((w) => {
        const g = grupos[w];
        if (g.length === 1) return g;
        const direto = (t) => g.reduce((s, o) => s + (o === t ? 0 : (h2h[`${t}|${o}`] ?? 0) - (h2h[`${o}|${t}`] ?? 0)), 0);
        return [...g].sort((a, b) => direto(b) - direto(a) || vConf[b] - vConf[a] || saldo[b] - saldo[a] || sorteio[b] - sorteio[a]);
      });
    };

    const mm = querRastro ? [] : null;
    let fase = '';
    const jogoUnico = (casa, fora, registrar = false) => {
      const j = { casa, fora, neutro: false };
      const m = sortearMargem(e, diferenca(e, j, forcaPlayoff(casa, fora)), rnd);
      atualizarElo(e, j, m);
      if (mm && registrar) mm.push({ fase, casa, fora, margem: m, vencedor: m > 0 ? casa : fora });
      return m > 0 ? casa : fora;
    };
    const serie = (alto, baixo) => {
      let va = 0, vb = 0, k = 0;
      const mandos = [alto, alto, baixo, baixo, alto, baixo, alto];
      while (va < 4 && vb < 4) {
        const casa = mandos[k++];
        const venc = jogoUnico(casa, casa === alto ? baixo : alto);
        if (venc === alto) va++; else vb++;
      }
      const venc = va === 4 ? alto : baixo;
      if (mm) mm.push({ fase, serie: true, alto, baixo, placar: `${Math.max(va, vb)}-${Math.min(va, vb)}`, vencedor: venc });
      return venc;
    };

    const campeoes = {};
    const ordens = {};
    for (const c of ['Leste', 'Oeste']) {
      const ord = ordenar(times.filter((t) => conf[t] === c));
      ordens[c] = ord;
      ord.forEach((t, k) => { res[t].seeds[k]++; });
      for (const t of ord.slice(0, 6)) res[t].top6++;
      for (const t of ord.slice(6, 10)) res[t].playin++;
      res[ord[0]].seed1++;
      // play-in
      fase = `Play-in ${c}`;
      const v78 = jogoUnico(ord[6], ord[7], true);
      const p78 = v78 === ord[6] ? ord[7] : ord[6];
      const v910 = jogoUnico(ord[8], ord[9], true);
      const oitavo = jogoUnico(p78, v910, true);
      const seeds = [...ord.slice(0, 6), v78, oitavo];
      for (const t of seeds) res[t].playoffs++;
      if (imp) { for (const t of seeds) imp.valor(t, 'playoffs'); for (const t of ord.slice(0, 6)) imp.valor(t, 'top6'); }
      const sd = (t) => seeds.indexOf(t);
      const par = (a, b) => (sd(a) < sd(b) ? serie(a, b) : serie(b, a));
      fase = `1ª rodada ${c}`;
      const r1 = [par(seeds[0], seeds[7]), par(seeds[3], seeds[4]), par(seeds[2], seeds[5]), par(seeds[1], seeds[6])];
      for (const t of r1) res[t].semis++;
      fase = `Semifinal ${c}`;
      const r2 = [par(r1[0], r1[1]), par(r1[2], r1[3])];
      for (const t of r2) res[t].final_conf++;
      fase = `Final ${c}`;
      campeoes[c] = par(r2[0], r2[1]);
      res[campeoes[c]].final++;
    }
    const [a, b] = [campeoes.Leste, campeoes.Oeste];
    const melhor = v[a] > v[b] || (v[a] === v[b] && sorteio[a] > sorteio[b]) ? a : b;
    fase = 'Finais da NBA';
    const campeao = serie(melhor, melhor === a ? b : a);
    res[campeao].titulo++;
    for (const t of times) res[t].vitorias += v[t];
    if (imp) imp.fechar();
    if (querRastro) rastro = { campeao, mata_mata: mm, ordens, tabela: Object.fromEntries(times.map((t) => [t, { v: v[t], saldo: saldo[t] }])) };
  }

  return {
    n,
    times: times.map((t) => {
      const r = res[t];
      return { time: t, conf: conf[t], vitorias: r.vitorias / n, top6: r.top6 / n, playin: r.playin / n, playoffs: r.playoffs / n,
        seed1: r.seed1 / n, semis: r.semis / n, final_conf: r.final_conf / n, final: r.final / n, titulo: r.titulo / n,
        seeds: r.seeds.map((x) => x / n), forca: forca.desfalcado[t], forca_cheio: forca.cheio[t], forca_playoff: forcaPlayoffTime[t] };
    }),
    proximos: faltam.map((j) => ({ id: j.id, prob_casa: probJogo[j.id] / n, travado: pTravado[j.id].map((x) => x / n) })),
    impacto: imp ? imp.resumir({ participantes: Object.fromEntries(faltam.map((j) => [j.id, [j.casa, j.fora]])) }) : null,
    rastro
  };
}
