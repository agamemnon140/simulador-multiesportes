import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../engine/rng.mjs';
import { chancePartida, chanceElo, LN10_400, sigmoide } from '../../engine/aoe2/modelo.mjs';
import { simularSerie, chanceSerie } from '../../engine/aoe2/serie.mjs';
import { simularTorneio } from '../../engine/aoe2/torneio.mjs';
import { projetarLadder, forcaERitmo } from '../../engine/aoe2/ladder.mjs';
import { forcaDasCivs, afinidades } from '../../engine/aoe2/civs.mjs';
import { replay } from '../../engine/aoe2/elo.mjs';
import { seriesDaPagina, infoboxDaPagina, premiosDaPagina, ligarChaveSimples } from '../../engine/aoe2/liquipedia.mjs';
import { normalizarMapa, tabelaDeMapas } from '../../engine/aoe2/dados.mjs';

const ctx = { mapas: { arabia: { aberto: 1, fechado: 0, agua: 0, hibrido: 0 }, arena: { aberto: 0, fechado: 1, agua: 0, hibrido: 0 } }, civs: null };

test('chance de partida é simétrica e cresce com a força', () => {
  const A = { forca: 1600 }, B = { forca: 1500 };
  const p = chancePartida(A, B);
  assert.ok(Math.abs(p + chancePartida(B, A) - 1) < 1e-12);
  assert.ok(Math.abs(p - chanceElo(100)) < 1e-12);
  const civs = { aberto: { franks: 0.1, goths: -0.1 } };
  assert.ok(chancePartida(A, B, { mapa: ctx.mapas.arabia, civA: 'franks', civB: 'goths', civs }) > p);
});

test('série melhor de 5 termina com 3 vitórias e respeita jogos já disputados', () => {
  const rnd = mulberry32(1);
  const A = { forca: 1500 }, B = { forca: 1500 };
  for (let i = 0; i < 200; i++) {
    const r = simularSerie(A, B, { bestof: 5, pool: ['arabia', 'arena'], regra: 'perdedor', jogos: [{ vence: 'a' }, { vence: 'a' }] }, ctx, rnd);
    assert.equal(Math.max(...r.placar), 3);
    assert.ok(r.placar[0] >= 2);
  }
  const { a } = chanceSerie({ forca: 1700 }, { forca: 1500 }, { bestof: 7 }, ctx, rnd, 3000);
  assert.ok(a > chanceElo(200), 'série longa amplia a vantagem do favorito');
});

test('torneio: chances de título somam 1 e o mais forte é favorito', () => {
  const jogadores = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, k) => [id, { id, nome: id, forca: 1500 + 100 * (3 - k) }]));
  const tor = {
    jogadores,
    series: [
      { id: 's1', fase: 'semi', a: { jogador: 'a' }, b: { jogador: 'd' }, bestof: 5 },
      { id: 's2', fase: 'semi', a: { jogador: 'b' }, b: { jogador: 'c' }, bestof: 5 },
      { id: 'f', fase: 'final', a: { vencedor: 's1' }, b: { vencedor: 's2' }, bestof: 7 }
    ],
    premios: { 1: 100, 2: 50 }
  };
  const r = simularTorneio(tor, ctx, { n: 3000 });
  const soma = r.jogadores.reduce((s, j) => s + j.titulo, 0);
  assert.ok(Math.abs(soma - 1) < 1e-9);
  assert.equal(r.jogadores[0].id, 'a');
  const premio = r.jogadores.reduce((s, j) => s + j.premio, 0);
  assert.ok(Math.abs(premio - 150) < 1e-6);
  const fixo = simularTorneio(tor, ctx, { n: 500, escolhas: { s1: 'd' } });
  assert.equal(fixo.jogadores.find((j) => j.id === 'a').titulo, 0);
});

test('torneio com grupos: os dois primeiros avançam', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const jogadores = Object.fromEntries(ids.map((id) => [id, { id, nome: id, forca: 1500 }]));
  const series = [];
  for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) series.push({ id: `g${i}${k}`, fase: 'grupos', grupo: 'A', a: { jogador: ids[i] }, b: { jogador: ids[k] }, bestof: 3 });
  series.push({ id: 'f', fase: 'final', a: { grupo: 'A', posicao: 1 }, b: { grupo: 'A', posicao: 2 }, bestof: 5 });
  const r = simularTorneio({ jogadores, grupos: [{ id: 'A', jogadores: ids, avancam: 2 }], series }, ctx, { n: 2000 });
  for (const j of r.jogadores) assert.ok(Math.abs(j.final - 0.5) < 0.06);
});

test('ladder: quem está acima da força tende a cair; chances de 1º somam 1', () => {
  const contas = [
    { id: 'x', nome: 'x', rating: 3000, forca: 2900, ritmo: 20 },
    { id: 'y', nome: 'y', rating: 2950, forca: 3000, ritmo: 20 },
    { id: 'z', nome: 'z', rating: 2800, forca: 2800, ritmo: 0 }
  ];
  const r = projetarLadder(contas, { semanas: 20, n: 1000 });
  assert.ok(Math.abs(r.reduce((s, c) => s + c.primeiro, 0) - 1) < 1e-9);
  const x = r.find((c) => c.id === 'x'), y = r.find((c) => c.id === 'y'), z = r.find((c) => c.id === 'z');
  assert.ok(y.primeiro > x.primeiro);
  assert.ok(x.final < 3000 && y.final > 2950);
  assert.equal(z.final, 2800);
  const fr = forcaERitmo([{ semana: '2026-11-02', rating: 2900, jogos: 10 }, { semana: '2026-11-09', rating: 3000, jogos: 10 }], '2026-12-14');
  assert.equal(fr.forca, 2950);
});

test('civs: a regressão recupera um efeito plantado', () => {
  const rnd = mulberry32(3);
  const verdade = { franks: 0.3, goths: -0.3, mayans: 0 };
  const civs = Object.keys(verdade);
  const partidas = [];
  for (let i = 0; i < 20000; i++) {
    const civA = civs[Math.floor(rnd() * 3)], civB = civs[Math.floor(rnd() * 3)];
    const dif = (rnd() - 0.5) * 200;
    const p = sigmoide(LN10_400 * dif + verdade[civA] - verdade[civB]);
    partidas.push({ tipo: 'aberto', civA, civB, dif, y: rnd() < p ? 1 : 0, patch: 1 });
  }
  const f = forcaDasCivs(partidas);
  assert.ok(Math.abs(f.aberto.franks - f.aberto.goths - 0.6) < 0.12, JSON.stringify(f.aberto));
  const af = afinidades([{ jogador: 'h', civ: 'franks', p: 0.5, y: 1 }]);
  assert.ok(af.h.franks > 0 && af.h.franks < 0.1);
});

test('Elo de torneio: o vencedor sobe e as previsões ficam entre 0 e 1', () => {
  const jogos = [];
  for (let i = 0; i < 50; i++) jogos.push({ data: '2025-01-01', a: ['h'], b: ['v'], y: 1, mapa: 'arabia' });
  jogos.push({ data: '2025-01-02', a: ['h', 'v'], b: ['x', 'y'], y: 1 });
  const { estado, previsoes } = replay(jogos, { mapas: ctx.mapas });
  assert.ok(estado.um.get('h').elo > estado.um.get('v').elo);
  assert.ok(estado.um.get('h').mapas.aberto > 0);
  assert.ok(estado.times.has('x'));
  assert.ok(previsoes.every((p) => p.p > 0 && p.p < 1));
});

test('Liquipedia: infobox, séries, jogos com civs e ligação da chave', () => {
  const w = `{{Infobox league|name=Torneio|liquipediatier=1|game=aoe2|mode=1v1|sdate=2026-10-01|prizepoolusd=$100,000}}
{{prize pool start}}{{Slot|place=1|usdprize=50,000}}{{Slot|place=2|usdprize=20,000}}
{{Bracket|Bracket/4|id=abc
|R1M1={{Match|bestof=5|opponent1={{1Opponent|Hera}}|opponent2={{1Opponent|p1=Liereyy}}|date=October 3, 2026 - 14:00 {{Abbr/CEST}}
 |map1={{Map|map=Arabia|winner=1|civs1=Franks|civs2={{Civ|Mayans}}}}
 |map2={{Map|map=[[Arena]]|winner=2}}|map3={{Map|map=Nomad|winner=1}}|map4={{Map|map=Four Lakes|winner=1}}}}
|R1M2={{Match|bestof=5|opponent1={{1Opponent|TheViper}}|opponent2={{1Opponent|MbL}}|winner=2}}
|R2M1={{Match|bestof=7|opponent1={{1Opponent|Hera}}|opponent2={{1Opponent|MbL}}}}
}}`;
  const ib = infoboxDaPagina(w);
  assert.equal(ib.tier, '1');
  assert.equal(ib.premio, 100000);
  assert.deepEqual(premiosDaPagina(w), { 1: 50000, 2: 20000 });
  const s = seriesDaPagina(w);
  assert.equal(s.length, 3);
  assert.deepEqual(s[0].placar, [3, 1]);
  assert.equal(s[0].vencedor, 'a');
  assert.deepEqual(s[0].jogos[0].civsB, ['mayans']);
  assert.equal(s[0].jogos[1].mapa, 'Arena');
  assert.equal(s[0].data, '2026-10-03');
  assert.deepEqual(ligarChaveSimples(s.map((x) => x.chave)).R1M2, { proxima: 'R2M1', lado: 'b' });
});

test('mapas: nomes da ladder e da Liquipedia batem', () => {
  assert.equal(normalizarMapa('rm_arabian_desert'), 'arabian desert');
  assert.equal(normalizarMapa('rm_qs_arena'), 'arena');
  assert.equal(normalizarMapa('Four Lakes'), normalizarMapa('rm_four-lakes'));
  const t = tabelaDeMapas([{ mapa: 'Coastal', aberto: 1, fechado: 0, agua: 1, hibrido: 2 }]);
  assert.equal(t.coastal.hibrido, 0.5);
});

test('montagem: coleta da Liquipedia vira Elo e torneio simulável', async () => {
  const { montarTorneios } = await import('../../engine/aoe2/montar.mjs');
  const antigo = `{{Infobox league|name=Antigo|liquipediatier=1|game=aoe2|sdate=2025-05-01|edate=2025-05-03}}
{{Bracket|Bracket/2|id=x|R1M1={{Match|bestof=5|opponent1={{1Opponent|Hera}}|opponent2={{1Opponent|MbL}}|date=2025-05-02
|map1={{Map|map=Arabia|winner=1}}|map2={{Map|map=Arena|winner=1}}|map3={{Map|map=Nomad|winner=1}}}}}}`;
  const atual = `{{Infobox league|name=Atual|liquipediatier=1|game=aoe2|sdate=2026-12-10|edate=2026-12-20|prizepoolusd=1000}}
{{Slot|place=1|usdprize=600}}{{Slot|place=2|usdprize=400}}
{{Bracket|Bracket/4|id=y
|R1M1={{Match|bestof=5|opponent1={{1Opponent|Hera}}|opponent2={{1Opponent|MbL}}|date=2026-12-12|map1={{Map|map=Arabia|winner=1}}}}
|R1M2={{Match|bestof=5|opponent1={{1Opponent|TheViper}}|opponent2={{1Opponent|Liereyy}}}}
|R2M1={{Match|bestof=7}}}}`;
  const coleta = { paginas: { Antigo: { texto: antigo }, Atual: { texto: atual } } };
  const r = montarTorneios(coleta, { n: 500, hoje: '2026-12-13' });
  assert.equal(r.historicoTorneios.length, 2);
  assert.equal(r.torneios.length, 1);
  const t = r.torneios[0];
  assert.ok(Math.abs(t.jogadores.reduce((s, j) => s + j.titulo, 0) - 1) < 1e-9);
  assert.ok(t.jogadores.find((j) => j.id === 'Hera').titulo > t.jogadores.find((j) => j.id === 'MbL').titulo);
  assert.ok(Math.abs(t.jogadores.reduce((s, j) => s + j.premio, 0) - 1000) < 1e-6);
});

test('temporada S-Tier: um campeão por torneio e prêmio distribuído', async () => {
  const { simularTemporadaS, ordemCabecas } = await import('../../engine/aoe2/temporada.mjs');
  assert.deepEqual(ordemCabecas(4), [1, 4, 2, 3]);
  const jogadores = Array.from({ length: 30 }, (_, i) => ({ id: `j${i}`, nome: `j${i}`, forca: 3000 - 40 * i }));
  const r = simularTemporadaS([{ id: 'a', participantes: 24, premio: 1000 }, { id: 'b', premio: null }], jogadores, ctx, { n: 300 });
  assert.ok(Math.abs(r.reduce((s, j) => s + j.titulos, 0) - 2) < 1e-9);
  assert.ok(Math.abs(r.reduce((s, j) => s + j.premio, 0) - 1000) < 1e-6);
  assert.equal(r[0].id, 'j0');
});
