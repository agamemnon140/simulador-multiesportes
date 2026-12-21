// Projeção da Copa do Mundo Feminina 2027: replay de todos os jogos de seleções desde 1956,
// Monte Carlo do torneio (repescagem, grupos e mata-mata) e o que a tela precisa, inclusive o
// estado do modelo para o "e se" no navegador.
import { readFileSync } from 'node:fs';
import { novaLinha, somar, ordenar } from '../../engine/futebol/torneio.mjs';
import { prepararJogos, rodar, PADRAO } from '../../engine/copa-feminina/modelo.mjs';
import { simularCopa, indiceReais, jogosDosGrupos, chanceDoJogo, RODADAS } from '../../engine/copa-feminina/copa.mjs';
import { previsao } from '../../engine/futebol/forca.mjs';
import { nome, bandeira } from '../../engine/copa-feminina/selecoes.mjs';

const ler = (f) => readFileSync(new URL(`../../data/copa-feminina/${f}`, import.meta.url), 'utf8');

// Datas de corte da evolução do passado: cada terça-feira desde 1º/9/2026 (a janela de
// amistosos antes do sorteio de 11/12/2026). Antes do sorteio a projeção usa os grupos que só
// seriam sorteados depois: mostra como a força das seleções andou, não uma previsão da época.
export function datasDeCorte() {
  const jogos = prepararJogos(ler('jogos.csv'));
  const fim = jogos.at(-1).data, out = [];
  const d = new Date('2026-09-01T12:00:00Z');
  for (; d.toISOString().slice(0, 10) <= fim; d.setUTCDate(d.getUTCDate() + 7)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// ate (AAAA-MM-DD): ignora os jogos de ate em diante (para a evolução do passado).
export function projetar({ n = 20000, ate = null } = {}) {
  const jogos = prepararJogos(ler('jogos.csv')).filter((j) => !ate || j.data < ate);
  const torneio = JSON.parse(ler('torneio.json'));
  const p = PADRAO;
  const { forca } = rodar(jogos, p);
  const reais = indiceReais(jogos, '2027-01-01');
  const sim = simularCopa(forca, torneio, p, { n, reais, impacto: !ate });
  const atualizado = jogos.at(-1).data;

  const participantes = sim.times.map((t) => t.time);
  // Força em gols: contra a seleção média da Copa (média geométrica dos 35), em campo neutro.
  const media = { atk: 1, def: 1 };
  for (const t of participantes) { media.atk *= forca.atk[t] ** (1 / participantes.length); media.def *= forca.def[t] ** (1 / participantes.length); }
  const f2 = { atk: { ...forca.atk, MEDIA: media.atk }, def: { ...forca.def, MEDIA: media.def } };
  const grupoDe = {};
  for (const [g, ts] of Object.entries(torneio.grupos)) ts.forEach((t, i) => { grupoDe[t] = { grupo: g, sorteio: i + 1 }; });
  for (const r of torneio.repescagem) { grupoDe[r.a] = { ...grupoDe[r.id], repescagem: r.id }; grupoDe[r.b] = { ...grupoDe[r.id], repescagem: r.id }; }

  const ultimos = (t) => jogos.filter((j) => j.casa === t || j.fora === t).slice(-5).map((j) => {
    const casa = j.casa === t, gp = casa ? j.gc : j.gf, gs = casa ? j.gf : j.gc;
    return { data: j.data, adversario: casa ? j.fora : j.casa, gp, gs, torneio: j.torneio };
  });

  const times = sim.times.map((t) => {
    const v = previsao(f2, t.time, 'MEDIA', { mc: p.total / 2, mf: p.total / 2, par: true });
    return {
      ...t, nome: nome(t.time), bandeira: bandeira(t.time), ...grupoDe[t.time],
      ataque: +v.lC.toFixed(3), defesa: +v.lF.toFixed(3), forca: +(v.lC - v.lF).toFixed(3),
      ultimos: ultimos(t.time).map((u) => ({ ...u, adversario_nome: nome(u.adversario) }))
    };
  }).sort((a, b) => b.titulo - a.titulo || b.forca - a.forca);

  const nomes = Object.fromEntries(participantes.map((t) => [t, { nome: nome(t), bandeira: bandeira(t) }]));
  const repescagem = torneio.repescagem.map((r) => ({ ...r, chance: chanceDoJogo(forca, p, torneio.sede, r.a, r.b) }));
  const jogosGrupo = jogosDosGrupos(torneio).map((j) => {
    const k = `${j.grupo}${j.pos[0]}${j.pos[1]}`;
    const real = reais.get(`${j.casa}|${j.fora}`) ?? null;
    const fixos = !/^R\d$/.test(j.casa) && !/^R\d$/.test(j.fora);
    return { ...j, sim: sim.jogos[k], hoje: fixos ? chanceDoJogo(forca, p, torneio.sede, j.casa, j.fora) : null, real, impacto: real ? null : sim.impacto?.[k] ?? null };
  });

  // Classificação real de cada grupo (só jogos da Copa já disputados; zerada até a estreia).
  const classificacao = Object.fromEntries(Object.entries(torneio.grupos).map(([g, ts]) => {
    const tab = Object.fromEntries(ts.map((t) => [t, novaLinha()])), h2h = [];
    for (const j of jogosGrupo) if (j.real) somar(tab, j.casa, j.fora, j.real.gc, j.real.gf, h2h);
    const ordem = ordenar(ts, tab, 'fifa', h2h, Object.fromEntries(ts.map((t, i) => [t, i])));
    return [g, ordem.map((t, i) => ({ pos: i + 1, time: t, ...tab[t], zona: i < 2 ? 'oitavas' : null }))];
  }));
  const repescagemReal = torneio.repescagem.map((r) => ({ id: r.id, a: r.a, b: r.b, real: reais.get(`${r.a}|${r.b}`) ?? null }));

  return {
    esporte: 'copa-feminina', temporada: '2027', atualizado, n: sim.n,
    torneio: { nome: torneio.nome, sede: torneio.sede, inicio: torneio.inicio, fim: torneio.fim, grupos: torneio.grupos, oitavas: torneio.oitavas },
    times, nomes, repescagem, jogos: jogosGrupo, finais: sim.finais, classificacao, repescagem_real: repescagemReal,
    jogos_base: jogos.length,
    estado: {
      p, torneio,
      forca: { atk: Object.fromEntries(participantes.map((t) => [t, forca.atk[t]])), def: Object.fromEntries(participantes.map((t) => [t, forca.def[t]])) },
      reais: [...reais.entries()].filter(([k]) => participantes.includes(k.split('|')[0]))
    },
    previsoes: [
      ...repescagem.map((r) => ({ jogo: `${r.id}-${r.a}-${r.b}`, data_jogo: r.mes, casa: r.a, fora: r.b, prob_casa: +r.chance.casa.toFixed(4), prob_empate: +r.chance.empate.toFixed(4) })),
      ...jogosGrupo.filter((j) => j.hoje).map((j) => ({ jogo: `G${j.id}`, data_jogo: torneio.inicio, casa: j.casa, fora: j.fora, prob_casa: +j.hoje.casa.toFixed(4), prob_empate: +j.hoje.empate.toFixed(4) }))
    ],
    evolucao: Object.fromEntries(times.map((t) => [t.time, { titulo: +t.titulo.toFixed(4), oitavas: +t.oitavas.toFixed(4) }]))
  };
}
