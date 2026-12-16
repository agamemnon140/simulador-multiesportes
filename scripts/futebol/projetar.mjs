// Projeção do futebol europeu: replay de todos os jogos desde 2021-22 (11 ligas, segundas
// divisões das cinco grandes, copas da UEFA e copas nacionais), Monte Carlo do que falta de
// cada liga e das três copas da UEFA, e o que a tela precisa (inclusive o estado do modelo
// para o "e se" no navegador).
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararJogos, rodar, PADRAO } from '../../engine/futebol/modelo.mjs';
import { previsao } from '../../engine/futebol/forca.mjs';
import { simularLiga, simularUefa } from '../../engine/futebol/temporada.mjs';
import { LIGAS, COMPETICOES, porId, temporadaDe } from '../../engine/futebol/competicoes.mjs';
import { coeficienteDe } from '../../engine/futebol/coeficiente.mjs';

const arq = (f) => new URL(`../../data/futebol/${f}`, import.meta.url);
const ler = (f) => readFileSync(arq(f), 'utf8');
const r3 = (x) => (x === null || x === undefined ? null : +x.toFixed(4));

export function projetar({ n = 10000 } = {}) {
  const jogos = prepararJogos(ler('jogos.csv'));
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

  const proximosDe = (lista, probs) => lista.filter((j) => j.gc === null && j.estado !== 'cancelado').slice(0, 60).map((j) => {
    const pr = previsao(forca, j.casa, j.fora, { ...ctxJogo(j) });
    return { id: j.id, data: j.data, hora: j.hora, casa: j.casa, fora: j.fora, fase: j.fase,
      p: [r3(pr.pH), r3(pr.pD), r3(pr.pA)], gols: [+pr.lC.toFixed(2), +pr.lF.toFixed(2)], sim: probs?.[j.id]?.map(r3) ?? null };
  });
  const ctxJogo = (j) => { const total = (gols[j.comp] ?? gols._geral).total, pc = j.neutro ? 0.5 : p.pesoCasa; return { mc: total * pc, mf: total * (1 - pc), par: p.par }; };
  const ultimosDe = (lista) => lista.filter((j) => j.gc !== null).slice(-12).reverse().map((j) => ({ id: j.id, data: j.data, casa: j.casa, fora: j.fora, gc: j.gc, gf: j.gf }));

  const usados = new Set();
  const ligas = [];
  for (const L of LIGAS) {
    const js = daTemp.filter((j) => j.comp === L.id);
    if (!js.length) continue;
    if (travado(L.id)) { ligas.push({ id: L.id, nome: L.nome, travado: ingestao.competicoes[L.id] }); continue; }
    const sim = simularLiga(forca, L, js, p, gols, { n });
    for (const t of sim.times) usados.add(t.clube);
    const jogadas = Math.max(...sim.times.map((t) => t.atual.J));
    ligas.push({
      id: L.id, nome: L.nome, pais: L.pais, zonas: L.zonas, split: !!L.split, playoffs: !!L.playoffs,
      rodada: jogadas, total: js.length, disputados: js.filter((j) => j.gc !== null).length,
      times: sim.times.map((t) => ({ ...t, pos: t.pos.map(r3), titulo: r3(t.titulo), topo: r3(t.topo), rebaixa: r3(t.rebaixa),
        pontos: +t.pontos.toFixed(2), saldo: +t.saldo.toFixed(2), ...nota(t.clube) }))
        .sort((a, b) => b.pontos - a.pontos),
      proximos: proximosDe(js, sim.jogos), ultimos: ultimosDe(js),
      conferencia: { football_data: ingestao.competicoes[L.id]?.football_data ?? null, divergencias: ingestao.competicoes[L.id]?.conferencia?.length ?? null }
    });
  }

  const uefa = [];
  for (const id of ['champions', 'europa', 'conference']) {
    const c = porId[id];
    const js = daTemp.filter((j) => j.comp === id);
    if (!js.length) continue;
    if (travado(id)) { uefa.push({ id, nome: c.nome, travado: ingestao.competicoes[id] }); continue; }
    const sim = simularUefa(forca, c, js, p, gols, { n });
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
      proximos: proximosDe(js, sim.jogos), ultimos: ultimosDe(js)
    });
  }

  // Ranking europeu: os clubes das 11 ligas e das copas da UEFA desta temporada, pela força.
  const ranking = [...usados].map((c) => ({ clube: c, liga: ligaDe.get(`${temporada}|${c}`) ?? null, ...nota(c) }))
    .sort((a, b) => b.forca - a.forca).slice(0, 100);

  const nomes = Object.fromEntries([...usados].map((c) => [c, clube(c)]));
  const amanha = (d, k) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  const limite = amanha(atualizado ?? '2026-01-01', 8);
  const previsoes = [...ligas, ...uefa].flatMap((l) => (l.proximos ?? []).filter((j) => j.data <= limite)
    .map((j) => ({ jogo: j.id, comp: l.id, data_jogo: j.data, casa: j.casa, fora: j.fora, prob_casa: j.p[0], prob_empate: j.p[1] })));

  const evolucao = {};
  for (const l of ligas) for (const t of l.times ?? []) evolucao[t.clube] = { liga: t.titulo };
  for (const u of uefa) for (const t of u.times ?? []) evolucao[t.clube] = { ...(evolucao[t.clube] ?? {}), [u.id]: t.titulo };

  return {
    esporte: 'futebol', temporada: `${temporada}-${String((temporada + 1) % 100).padStart(2, '0')}`, atualizado, n,
    ligas, uefa, ranking, nomes,
    jogos_base: jogos.filter((j) => j.gc !== null).length,
    copas: COMPETICOES.filter((c) => c.tipo === 'copa').map((c) => ({ id: c.id, nome: c.nome, jogos: daTemp.filter((j) => j.comp === c.id).length })),
    estado: {
      p, gols,
      forca: { atk: Object.fromEntries([...usados].map((c) => [c, forca.atk[c]])), def: Object.fromEntries([...usados].map((c) => [c, forca.def[c]])) },
      ligas: Object.fromEntries(ligas.filter((l) => !l.travado).map((l) => [l.id, daTemp.filter((j) => j.comp === l.id)
        .map(({ id, data, comp, casa, fora, gc, gf, estado, neutro }) => ({ id, data, comp, casa, fora, gc, gf, estado, neutro }))]))
    },
    previsoes, evolucao
  };
}

export { temporadaDe };
